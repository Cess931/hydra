// A farmer camera is either a DroidCam phone on the local Wi-Fi (IP + port)
// or an internet camera link, e.g. an ESP32-CAM exposed through a Cloudflare Tunnel.

export function isCameraUrl(host: string) {
  try {
    return new URL(host).protocol === "https:";
  } catch {
    return false;
  }
}

/** Browser URL for the live stream. ESP32 CameraWebServer streams at /stream. */
export function cameraStreamUrl(host: string, port: number) {
  if (isCameraUrl(host)) {
    const u = new URL(host);
    if (u.pathname === "/" || u.pathname === "") u.pathname = "/stream";
    return u.toString();
  }
  return `/api/droidcam?host=${encodeURIComponent(host)}&port=${port}&t=${Date.now()}`;
}
