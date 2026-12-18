// HydroSense has one real set of hardware (sensors ESP32 + ESP32-CAM), registered to this system.
// Every farmer account shows its live feeds: readings, charts, pump and camera.
// Each account still keeps its own profile, saved scans and alert emails.
// Safe on both the server and the browser (no secrets here).
export const SHARED_KIT = "HS-4FBDF4";

/** The system whose live sensors and camera an account shows (for now: the shared kit, for everyone) */
export const liveSystemFor = (systemId: string) => (systemId ? SHARED_KIT : systemId);
