// HydroSense camera relay: runs on a computer on the same Wi-Fi as the ESP32-CAM.
// Sends every photo live to the dashboard over Supabase Realtime (about 5-8 per second),
// and uploads one photo every few seconds to the website as a fallback.
//
//   node esp32/relay.mjs <camera-key> [camera-ip]
//
// The camera key is in HydroSense Admin -> Cameras. Do not commit it.
import { createClient } from "@supabase/supabase-js";

const KEY = process.argv[2] || process.env.CAMERA_KEY;
const CAM = process.argv[3] || process.env.CAMERA_IP || "192.168.100.93";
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
console.log(`Live: ${CAM} -> Supabase Realtime channel camera-${SYSTEM_ID}`);

// Sharpest settings found for this ESP32-CAM; it forgets them after a power cut,
// so check every 30 s and put them back when it has reset.
const BEST = { framesize: 12, quality: 10, awb: 1, awb_gain: 1, aec: 1, aec2: 1, agc: 1, gainceiling: 2,
  bpc: 1, wpc: 1, raw_gma: 1, lenc: 1, dcw: 1, contrast: 1, saturation: 1 };
async function ensureSettings() {
  try {
    const st = await (await fetch(`http://${CAM}/status`, { signal: AbortSignal.timeout(4000) })).json();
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

    if (lastError) console.log(`${now()} recovered`);
    lastError = "";
    if (Date.now() - windowStart >= 10000) {
      console.log(`${now()} ${(sent / ((Date.now() - windowStart) / 1000)).toFixed(1)} photos/s, ${jpeg.length} bytes each`);
      sent = 0;
      windowStart = Date.now();
    }
  } catch (err) {
    report(err instanceof Error ? err.message : String(err));
    await new Promise((r) => setTimeout(r, 1000));
  }
}
