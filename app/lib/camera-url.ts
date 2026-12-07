// Each farmer's camera is an ESP32-CAM reached through an https link
// (for example a Cloudflare Tunnel to the ESP32's CameraWebServer on port 81).

export function isCameraUrl(host: string) {
  try {
    return new URL(host).protocol === "https:";
  } catch {
    return false;
  }
}

/** Live stream URL. ESP32 CameraWebServer streams at /stream. */
export function cameraStreamUrl(link: string) {
  const u = new URL(link);
  if (u.pathname === "/" || u.pathname === "") u.pathname = "/stream";
  return u.toString();
}
