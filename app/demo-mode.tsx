"use client";

// Demo mode: the pH and EC cards show sample readings instead of the ESP32's, for presenting the system while
// those probes are being repaired. Temperature, water level and the pump stay live. Always labelled "Demo data" on screen. Sample readings are never saved, never sent
// to the server, and never trigger emails or SMS. Saved in this browser only.
import { useSyncExternalStore } from "react";
import { FlaskConical } from "lucide-react";

const KEY = "hydra-demo-mode";
const EVENT = "hydra-demo-mode-change";

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange); // another tab switched it
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function read() {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

/** true while Demo mode is on (always false on the server, so the first page load matches) */
export function useDemoMode(): boolean {
  return useSyncExternalStore(subscribe, read, () => false);
}

export function setDemoMode(on: boolean) {
  try {
    if (on) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // storage blocked: nothing to remember
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Small "Demo data" label for a reading that comes from Demo mode */
export function DemoBadge({ className = "" }: { className?: string }) {
  return (
    <span
      title="Sample reading from Demo mode, not from the sensors"
      className={`inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900 whitespace-nowrap ${className}`}
    >
      <FlaskConical className="w-3 h-3" aria-hidden="true" />
      Demo data
    </span>
  );
}

/** Banner shown on every screen while Demo mode is on */
export function DemoBanner() {
  const demo = useDemoMode();
  if (!demo) return null;
  return (
    <div
      role="status"
      className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"
    >
      <FlaskConical className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span className="flex-1 min-w-48">
        <b>Demo mode:</b> pH and EC show sample readings while the probes are being repaired. Temperature and water level are live.
      </span>
      <button
        type="button"
        onClick={() => setDemoMode(false)}
        className="rounded-lg border border-amber-400 bg-white px-2.5 py-1 font-semibold hover:bg-amber-100 transition"
      >
        Show live sensors
      </button>
    </div>
  );
}
