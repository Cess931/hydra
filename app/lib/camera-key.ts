// ESP32-CAM push camera: the ESP32 uploads JPEG frames to /api/camera-frame.
// Each farmer's camera key is derived from their secret token, so no extra settings are needed.
import { createHmac, timingSafeEqual } from "crypto";

/** Systems allowed to use a camera. Only Bill's system for now. */
export const CAMERA_SYSTEMS = ["HS-4FBDF4"];

export const cameraAllowed = (systemId: string) => CAMERA_SYSTEMS.includes(systemId);

export function cameraKey(token: string) {
  return createHmac("sha256", token).update("hydra-camera-v1").digest("hex").slice(0, 32);
}

export function cameraKeyMatches(token: string, key: string) {
  const a = Buffer.from(cameraKey(token));
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}
