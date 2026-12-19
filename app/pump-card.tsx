"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, Power, WifiOff } from "lucide-react";

// Refill pump (XY-MOS on D26): the ESP32 sends pump on/off and a note saying why, every second.
// These match the firmware's refill rule in esp32/hydra_sensors/hydra_sensors.ino for the 8 in tank
// (it starts at 5.5 cm, which the dashboard shows rounded as 6 cm, and stops at 3.5 cm).
const START_CM = 8;
const STOP_CM = 4;

// "ON" only means the ESP32 is switching the pump on: it cannot tell whether a pump is plugged in or moving
// water. So the card watches the level itself: on for this long without the water coming up this much = warn.
// It only warns; the firmware keeps the pump running (no resting).
const NO_RISE_MS = 90_000;
const RISE_CM = 1;

type Look = { title: string; text: string; tone: "run" | "ok" | "wait" | "bad" | "none"; Icon: typeof Power };

function lookFor(live: boolean, pump: boolean | null, note: string | null, distance: number | null, notRising: boolean): Look {
  if (!live) return { title: "Unknown", text: "The sensors are offline, so the pump's state can't be seen.", tone: "none", Icon: WifiOff };
  if (pump === null) return { title: "Not reported", text: "This ESP32 isn't sending pump data. Upload the latest firmware.", tone: "none", Icon: Power };
  const n = note ?? "";
  if (pump && n === "test run") return { title: "Running (test)", text: "A test run from the Serial Monitor.", tone: "run", Icon: Power };
  if (pump && notRising)
    return {
      title: "Running, but water isn't rising",
      text: "The pump has been on for over 90 seconds and the water level hasn't gone up. Check that the pump is plugged in and fully underwater, the hose isn't kinked, and the supply has water.",
      tone: "bad",
      Icon: AlertTriangle,
    };
  if (pump) {
    const left = distance === null ? "" : distance > STOP_CM ? ` ${Math.round((distance - STOP_CM) * 10) / 10} cm to go.` : "";
    return { title: "Running", text: `Filling the tank back to ${STOP_CM} cm from the sensor.${left}`, tone: "run", Icon: Power };
  }
  if (n.startsWith("LOCKED")) return { title: "Stopped for safety", text: "It ran 3 times without filling the tank. Check the water supply, hose and pump, then send 'pump auto'.", tone: "bad", Icon: AlertTriangle };
  if (n.startsWith("paused")) return { title: "Resting", text: "The last refill took too long, so it rests 1 minute before trying again.", tone: "wait", Icon: Clock };
  if (n.startsWith("off")) return { title: "Automatic refill off", text: "Turned off from the Serial Monitor. Send 'pump auto' to turn it back on.", tone: "wait", Icon: Power };
  if (n.includes("no level")) return { title: "Off", text: "Waiting for a water level reading: the pump never runs without one.", tone: "wait", Icon: Clock };
  if (n === "low, confirming") return { title: "Starting soon", text: "The water is very low: checking it for 3 seconds before starting.", tone: "wait", Icon: Clock };
  return { title: "Off", text: n === "refilled" ? "Just finished refilling. The water is at the optimal level." : "The water level is fine.", tone: "ok", Icon: CheckCircle2 };
}

const TONES = {
  run: { dot: "bg-sky-500 animate-pulse", badge: "bg-sky-50 text-sky-700 border-sky-200", icon: "text-sky-600" },
  ok: { dot: "bg-[#7cb342]", badge: "bg-[#7cb342]/10 text-[#4f7f25] border-[#7cb342]/30", icon: "text-[#6b9a3d]" },
  wait: { dot: "bg-amber-400", badge: "bg-amber-50 text-amber-700 border-amber-200", icon: "text-amber-600" },
  bad: { dot: "bg-red-500 animate-pulse", badge: "bg-red-50 text-red-700 border-red-200", icon: "text-red-600" },
  none: { dot: "bg-stone-300", badge: "bg-stone-100 text-stone-600 border-stone-200", icon: "text-stone-400" },
};

/**
 * True while the pump is reported ON but the water hasn't come up RISE_CM in the last NO_RISE_MS.
 * Distance is measured down to the water, so rising water = a smaller number. Only the lowest distance seen
 * since the pump turned on counts as progress, so the ultrasonic's +-1 cm jitter can't keep resetting it.
 */
function useNotRising(live: boolean, pump: boolean | null, distance: number | null) {
  const [notRising, setNotRising] = useState(false);
  const latest = useRef({ live, pump, distance });
  const track = useRef({ on: false, best: 0, bestAt: 0 });
  useEffect(() => {
    latest.current = { live, pump, distance };
  });
  useEffect(() => {
    const tick = () => {
      const { live, pump, distance } = latest.current;
      const t = track.current;
      const now = Date.now();
      if (!live || !pump || distance === null) {
        t.on = false;
        setNotRising(false);
        return;
      }
      if (!t.on) Object.assign(t, { on: true, best: distance, bestAt: now });
      else if (distance <= t.best - RISE_CM) Object.assign(t, { best: distance, bestAt: now });
      setNotRising(now - t.bestAt >= NO_RISE_MS);
    };
    tick();
    const id = setInterval(tick, 2000);
    return () => clearInterval(id);
  }, []);
  return notRising;
}

/** Refill pump panel on the farmer's home dashboard */
export default function PumpCard({ live, pump, note, distance }: { live: boolean; pump: boolean | null; note: string | null; distance: number | null }) {
  const notRising = useNotRising(live, pump, distance);
  const look = lookFor(live, pump, note, distance, notRising);
  const t = TONES[look.tone];
  return (
    <div className="p-4 rounded-2xl bg-white border border-[#a3c585]/20">
      <div className="flex items-center gap-2 mb-3">
        <Power className="w-4 h-4 text-[#6b9a3d]" />
        <h3 className="text-xs font-semibold text-stone-800 tracking-wider uppercase">Refill Pump</h3>
        <span className="ml-auto text-[10px] text-stone-500">Automatic</span>
      </div>
      <div className="flex items-start gap-3">
        <div className="p-2.5 rounded-xl bg-[#f6f4ec]">
          <look.Icon className={`w-6 h-6 ${t.icon}`} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`w-2.5 h-2.5 rounded-full ${t.dot}`} aria-hidden="true" />
            <span className="text-lg font-bold text-[#1f3324]">{look.title}</span>
            {live && pump !== null && (
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${t.badge}`}>{pump ? "ON" : "OFF"}</span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-stone-600">{look.text}</p>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 mt-3 text-center">
        {[
          ["Water now", live && distance !== null ? `${distance} cm` : "--"],
          ["Starts at", `${START_CM} cm`],
          ["Stops at", `${STOP_CM} cm`],
        ].map(([k, v]) => (
          <div key={k} className="py-2 rounded-xl bg-[#f6f4ec]">
            <div className="text-[10px] text-stone-500">{k}</div>
            <div className="text-sm font-semibold text-[#1f3324] tabular-nums">{v}</div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[10px] text-stone-500">Distance from the sensor down to the water: a bigger number means less water.</p>
    </div>
  );
}
