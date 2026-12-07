// HydroSense camera relay: runs on a computer on the same Wi-Fi as the ESP32-CAM.
// Sends every photo live to the dashboard over Supabase Realtime (about 5-8 per second),
// and uploads one photo every few seconds to the website as a fallback.
//
//   node esp32/relay.mjs <camera-key> [camera-ip]
//
// The camera IP is found automatically: the relay remembers the last address
// (esp32/.camera-ip) and, if the camera is not there, scans the laptop's
// current Wi-Fi network for an ESP32-CAM. Works on any Wi-Fi or hotspot.
//
// The camera key is in HydroSense Admin -> Cameras. Do not commit it.
import { createClient } from "@supabase/supabase-js";
import { networkInterfaces } from "node:os";
import { readFileSync, writeFileSync } from "node:fs";

const KEY = process.argv[2] || process.env.CAMERA_KEY;
const CACHE = new URL("./.camera-ip", import.meta.url);
let CAM = process.argv[3] || process.env.CAMERA_IP || "";
const SYSTEM_ID = process.env.SYSTEM_ID || "HS-4FBDF4";
const SITE = process.env.SITE || "https://hydra-five-blue.vercel.app";
const SUPABASE_URL = "https://lvypwjcqekobdyqegeoq.supabase.co";
const PUBLISHABLE_KEY = "sb_publishable_3imtf2c01zZbOSYsccuvGw_XBS3Z2hM";
const FALLBACK_EVERY_MS = 3000;

if (!KEY) {
  console.error("Usage: node esp32/relay.mjs <camera-key> [camera-ip]");
  process.exit(1);
}

const upload = `${SITE}/api/camera-frame?systemId=${encodeURIComponent(SYSTEM_ID)}&key=${encodeURIComponent(KEY)}`;
const now = () => new Date().toLocaleTimeString();
let lastError = "";

// Is there an ESP32-CAM at this address? (its /status JSON has xclk + framesize)
async function isCamera(ip, ms = 1500) {
  try {
    const r = await fetch(`http://${ip}/status`, { signal: AbortSignal.timeout(ms) });
    const j = await r.json();
    return "framesize" in j && "xclk" in j;
  } catch {
    return false;
  }
}

// Scan every IPv4 /24 network the laptop is on, 64 addresses at a time
async function scanForCamera() {
  const nets = Object.values(networkInterfaces())
    .flat()
    .filter((n) => n && n.family === "IPv4" && !n.internal && !n.address.startsWith("169.254."));
  for (const n of nets) {
    const base = n.address.split(".").slice(0, 3).join(".");
    console.log(`${now()} looking for the camera on ${base}.0/24 (laptop is ${n.address})`);
    const ips = Array.from({ length: 254 }, (_, i) => `${base}.${i + 1}`).filter((ip) => ip !== n.address);
    for (let i = 0; i < ips.length; i += 64) {
      const batch = ips.slice(i, i + 64);
      const hits = await Promise.all(batch.map((ip) => isCamera(ip).then((ok) => (ok ? ip : ""))));
      const found = hits.find(Boolean);
      if (found) return found;
    }
  }
  return "";
}

async function findCamera() {
  const candidates = [CAM];
  try {
    candidates.push(readFileSync(CACHE, "utf8").trim());
  } catch {}
  candidates.push("hydrasense-cam.local", "192.168.100.93");
  for (const ip of [...new Set(candidates.filter(Boolean))]) if (await isCamera(ip)) return ip;
  return scanForCamera();
}

async function locateCamera() {
  for (;;) {
    const ip = await findCamera();
    if (ip) {
      if (ip !== CAM) console.log(`${now()} camera found at ${ip}`);
      CAM = ip;
      try {
        writeFileSync(CACHE, ip);
      } catch {}
      return;
    }
    report("camera not found on this network - is it powered and on the same Wi-Fi? retrying in 15 s");
    await new Promise((r) => setTimeout(r, 15000));
  }
}
const report = (msg) => {
  if (msg !== lastError) console.error(`${now()} ${msg}`);
  lastError = msg;
};

// The website checks the camera key once, so a wrong key stops the relay early
const check = await fetch(upload, { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: Buffer.alloc(0) });
if (check.status === 401 || check.status === 403) {
  console.error(`Camera key rejected: ${await check.text()}`);
  process.exit(1);
}

const sb = createClient(SUPABASE_URL, PUBLISHABLE_KEY, { realtime: { params: { eventsPerSecond: 20 } } });
const channel = sb.channel(`camera-${SYSTEM_ID}`, { config: { broadcast: { ack: false } } });
await new Promise((resolve) =>
  channel.subscribe((status) => {
    if (status === "SUBSCRIBED") resolve();
    else if (status !== "CLOSED") report(`live channel: ${status}`);
  }),
);
await locateCamera();
console.log(`Live: ${CAM} -> Supabase Realtime channel camera-${SYSTEM_ID}`);

// Sharpest settings found for this ESP32-CAM; it forgets them after a power cut,
// so check every 30 s and put them back when it has reset.
const BEST = { framesize: 12, quality: 10, awb: 1, awb_gain: 1, aec: 1, aec2: 1, agc: 1, gainceiling: 2,
  bpc: 1, wpc: 1, raw_gma: 1, lenc: 1, dcw: 1, contrast: 1, saturation: 1 };
async function ensureSettings() {
  try {
    const st = await (await fetch(`http://${CAM}/status`, { signal: AbortSignal.timeout(4000) })).json();
    if (st.hydra) return; // HydroSense firmware tunes itself at start-up
    const wrong = Object.entries(BEST).filter(([k, v]) => st[k] !== v);
    if (st.xclk === 5 && !wrong.length) return;
    console.log(`${now()} camera settings reset - applying sharp settings`);
    if (st.xclk !== 5) await fetch(`http://${CAM}/xclk?xclk=5`, { signal: AbortSignal.timeout(4000) });
    for (const [k, v] of Object.entries(BEST))
      await fetch(`http://${CAM}/control?var=${k}&val=${v}`, { signal: AbortSignal.timeout(4000) }).catch(() => {});
  } catch {
    // camera offline; the capture loop reports it
  }
}
await ensureSettings();
let lastSettingsCheck = Date.now();

let lastFallback = 0;
let failures = 0;
let lastInfo = 0;
let fps = 0;

// Tell the dashboard where the camera is right now (it adapts to the new IP)
const laptopIp = () =>
  Object.values(networkInterfaces())
    .flat()
    .find((n) => n && n.family === "IPv4" && !n.internal && n.address.split(".").slice(0, 3).join(".") === CAM.split(".").slice(0, 3).join("."))
    ?.address || "";
function sendInfo() {
  lastInfo = Date.now();
  channel.send({ type: "broadcast", event: "info", payload: { cameraIp: CAM, laptopIp: laptopIp(), fps, t: Date.now() } }).catch(() => {});
}
let sent = 0;
let windowStart = Date.now();

for (;;) {
  if (Date.now() - lastSettingsCheck > 30000) {
    lastSettingsCheck = Date.now();
    await ensureSettings();
  }
  try {
    const shot = await fetch(`http://${CAM}/capture?t=${Date.now()}`, { signal: AbortSignal.timeout(5000) });
    if (!shot.ok) throw new Error(`camera answered ${shot.status}`);
    const jpeg = Buffer.from(await shot.arrayBuffer());
    const t = Date.now();

    await channel.send({ type: "broadcast", event: "frame", payload: { t, jpg: jpeg.toString("base64") } });
    sent++;

    // Occasional upload so the page still works if the live channel is blocked
    if (t - lastFallback > FALLBACK_EVERY_MS) {
      lastFallback = t;
      fetch(upload, { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: jpeg }).catch(() => {});
    }

    failures = 0;
    if (t - lastInfo > 5000) sendInfo();
    if (lastError) console.log(`${now()} recovered`);
    lastError = "";
    if (Date.now() - windowStart >= 10000) {
      fps = Math.round((sent / ((Date.now() - windowStart) / 1000)) * 10) / 10;
      console.log(`${now()} ${(sent / ((Date.now() - windowStart) / 1000)).toFixed(1)} photos/s, ${jpeg.length} bytes each`);
      sent = 0;
      windowStart = Date.now();
    }
  } catch (err) {
    report(err instanceof Error ? err.message : String(err));
    // Camera gone (new Wi-Fi, new IP after restart): search again
    if (++failures >= 5) {
      failures = 0;
      await locateCamera();
      await ensureSettings();
      sendInfo();
    } else await new Promise((r) => setTimeout(r, 1000));
  }
}
