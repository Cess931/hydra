// HydroSense camera relay: runs on a computer on the same Wi-Fi as the ESP32-CAM.
// Grabs a photo from the camera about 3 times a second and sends it to the website.
//
//   node esp32/relay.mjs <camera-key> [camera-ip]
//
// The camera key is in HydroSense Admin -> Cameras. Do not commit it.

const KEY = process.argv[2] || process.env.CAMERA_KEY;
const CAM = process.argv[3] || process.env.CAMERA_IP || "192.168.100.93";
const SYSTEM_ID = process.env.SYSTEM_ID || "HS-4FBDF4";
const SITE = process.env.SITE || "https://hydra-five-blue.vercel.app";
const EVERY_MS = Number(process.env.EVERY_MS || 300);

if (!KEY) {
  console.error("Usage: node esp32/relay.mjs <camera-key> [camera-ip]");
  process.exit(1);
}

const target = `${SITE}/api/camera-frame?systemId=${encodeURIComponent(SYSTEM_ID)}&key=${encodeURIComponent(KEY)}`;
let sent = 0;
let lastError = "";

async function once() {
  const shot = await fetch(`http://${CAM}/capture?t=${Date.now()}`, { signal: AbortSignal.timeout(5000) });
  if (!shot.ok) throw new Error(`camera answered ${shot.status}`);
  const jpeg = Buffer.from(await shot.arrayBuffer());
  const res = await fetch(target, {
    method: "POST",
    headers: { "Content-Type": "image/jpeg" },
    body: jpeg,
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`website answered ${res.status}: ${await res.text()}`);
  sent++;
  if (lastError) console.log(`${new Date().toLocaleTimeString()} recovered`);
  lastError = "";
  if (sent === 1 || sent % 60 === 0) console.log(`${new Date().toLocaleTimeString()} sent ${sent} photos (${jpeg.length} bytes)`);
}

// Keep a few uploads in flight so a slow upload doesn't hold up the next photo
const IN_FLIGHT = Number(process.env.IN_FLIGHT || 3);
let busy = 0;

console.log(`Relaying ${CAM} -> ${SITE} for ${SYSTEM_ID} (every ${EVERY_MS} ms, ${IN_FLIGHT} in flight)`);
setInterval(() => {
  if (busy >= IN_FLIGHT) return;
  busy++;
  once()
    .catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg !== lastError) console.error(`${new Date().toLocaleTimeString()} ${msg}`);
      lastError = msg;
      if (msg.includes("401") || msg.includes("403")) process.exit(1); // wrong key: stop
    })
    .finally(() => busy--);
}, EVERY_MS);
