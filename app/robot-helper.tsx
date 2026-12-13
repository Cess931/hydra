"use client";

import { useEffect, useMemo, useState } from "react";
import { X, ChevronRight, RefreshCw } from "lucide-react";
import { tempGrade } from "./lib/temp-grade";
import { ecGrade } from "./lib/ec-grade";
import { waterGrade } from "./lib/water-grade";

type Readings = { pH: number | null; temp: number | null; ec: number | null; waterDistance: number | null };
export type HelperTarget = "home" | "analytics" | "cameras" | "alerts" | "reports";
type Tip = { level: "good" | "warn"; text: string; go?: HelperTarget; action?: string };

// Simple care rules for leafy greens (lettuce) in hydroponics
function tipsFor({ pH, temp, ec, waterDistance }: Readings, live: boolean, name: string): Tip[] {
  const camera: Tip = { level: "good", text: "Plant Monitoring checks your leaves every 10 seconds.", go: "cameras", action: "Open camera" };
  // No advice without real readings
  if (!live) return [{ level: "warn", text: `Hi ${name}! Your sensors are offline, so I can't check your water right now.`, go: "alerts", action: "Open alerts" }, camera];

  const tips: Tip[] = [];
  if (pH === null) tips.push({ level: "warn", text: "No pH reading. Check the pH board's wires and probe.", go: "home", action: "Check sensor" });
  else if (pH < 5.5) tips.push({ level: "warn", text: `pH is low (${pH}). Add a little pH Up to reach 5.5–6.5.`, go: "home", action: "Check water" });
  else if (pH > 6.5) tips.push({ level: "warn", text: `pH is high (${pH}). Add a little pH Down to reach 5.5–6.5.`, go: "home", action: "Check water" });
  else tips.push({ level: "good", text: `pH ${pH} is just right for your plants.`, go: "home", action: "View pH" });

  const g = temp === null ? null : tempGrade(temp);
  tips.push(
    !g
      ? { level: "warn", text: "No water temperature reading. Check the temperature sensor's wires.", go: "home", action: "Check sensor" }
      : g.ok
      ? { level: "good", text: `Water ${temp}°C is ${g.label.toLowerCase()} (${g.range}).`, go: "analytics", action: "See grading" }
      : { level: "warn", text: `Water ${temp}°C is ${g.label.toLowerCase()}. ${g.action}`, go: "analytics", action: "See grading" },
  );

  if (ec === null) tips.push({ level: "warn", text: "No EC reading. Check that the TDS probe is in the water.", go: "home", action: "Check sensor" });
  else {
    const e = ecGrade(ec);
    const text = `EC ${ec} mS/cm is ${e.label.toLowerCase()}. ${e.message}`;
    tips.push(e.ok ? { level: "good", text, go: "analytics", action: "See trends" } : { level: "warn", text, go: "home", action: "Check nutrients" });
  }

  if (waterDistance === null) tips.push({ level: "warn", text: "No water level reading. Check the ultrasonic sensor.", go: "home", action: "Check sensor" });
  else {
    const w = waterGrade(waterDistance);
    tips.push({ level: w.ok ? "good" : "warn", text: `Water level is ${w.label.toLowerCase()} (${waterDistance} cm from the sensor). ${w.message}`, go: "home", action: "Check water" });
  }

  const warnings = tips.filter((t) => t.level === "warn").length;
  tips.unshift(
    warnings
      ? { level: "warn", text: `Hi ${name}! ${warnings} thing${warnings > 1 ? "s" : ""} need${warnings > 1 ? "" : "s"} your attention.`, go: "alerts", action: "Open alerts" }
      : { level: "good", text: `Hi ${name}! Everything looks healthy today.`, go: "reports", action: "Open reports" },
  );
  tips.push(camera);
  return tips;
}

function Robot({ size = 64 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      {/* antenna with a sprout */}
      <line x1="50" y1="22" x2="50" y2="10" stroke="#4f7f25" strokeWidth="4" strokeLinecap="round" />
      <path d="M50 11c-6-7-14-6-15-1 6 3 11 3 15 1z" fill="#a8d46f" />
      <path d="M50 11c6-7 14-6 15-1-6 3-11 3-15 1z" fill="#7cb342" />
      {/* ears */}
      <rect x="8" y="42" width="12" height="22" rx="5" fill="#4f7f25" />
      <rect x="80" y="42" width="12" height="22" rx="5" fill="#4f7f25" />
      {/* head */}
      <rect x="16" y="22" width="68" height="62" rx="22" fill="#7cb342" />
      <rect x="24" y="31" width="52" height="42" rx="15" fill="#1f3324" />
      {/* eyes */}
      <rect x="35" y="41" width="9" height="13" rx="4.5" fill="#f6f4ec" className="robot-eye" />
      <rect x="56" y="41" width="9" height="13" rx="4.5" fill="#f6f4ec" className="robot-eye" />
      {/* cheeks + smile */}
      <circle cx="31" cy="60" r="3.5" fill="#d98a7a" opacity="0.85" />
      <circle cx="69" cy="60" r="3.5" fill="#d98a7a" opacity="0.85" />
      <path d="M43 61q7 6 14 0" stroke="#a8d46f" strokeWidth="3" fill="none" strokeLinecap="round" />
      {/* water drop below */}
      <path d="M50 84c-4 6-5 8-5 10a5 5 0 0010 0c0-2-1-4-5-10z" fill="#3b82f6" />
    </svg>
  );
}

export default function RobotHelper({
  readings,
  live,
  name,
  onNavigate,
}: {
  readings: Readings;
  live: boolean;
  name: string;
  onNavigate?: (tab: HelperTarget) => void;
}) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [hidden, setHidden] = useState(false);
  const tips = useMemo(() => tipsFor(readings, live, name.split(" ")[0] || name), [readings, live, name]);
  const tip = tips[index % tips.length];

  function go(t: Tip) {
    if (!t.go || !onNavigate) return;
    onNavigate(t.go);
    setOpen(false);
  }

  // Rotate the bubble message
  useEffect(() => {
    const timer = setInterval(() => setIndex((i) => i + 1), 8000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="fixed right-4 bottom-24 lg:right-8 lg:bottom-8 z-60 flex flex-col items-end gap-3">
      {open && (
        <div className="w-80 max-w-[calc(100vw-2rem)] rounded-2xl bg-white border border-stone-200 shadow-2xl overflow-hidden animate-fadeIn">
          <div className="flex items-center justify-between px-4 py-3 bg-[#1f3324] text-white">
            <div className="flex items-center gap-2">
              <Robot size={28} />
              <div className="leading-tight">
                <div className="text-sm font-semibold">Sprout</div>
                <div className="text-[11px] text-[#c9d6b5]">Your HydroSense helper</div>
              </div>
            </div>
            <button onClick={() => setOpen(false)} className="p-1 rounded-lg hover:bg-white/10" aria-label="Close tips">
              <X className="w-4 h-4" />
            </button>
          </div>
          <ul className="p-3 space-y-2 max-h-80 overflow-y-auto">
            {tips.map((t, i) => (
              <li key={i}>
                <button
                  onClick={() => go(t)}
                  disabled={!t.go}
                  className={`group w-full text-left text-sm px-3 py-2 rounded-xl border transition hover:shadow-sm ${
                    t.level === "warn"
                      ? "bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100"
                      : "bg-[#7cb342]/10 border-[#7cb342]/25 text-[#2c4a33] hover:bg-[#7cb342]/20"
                  }`}
                >
                  <span className="block">{t.text}</span>
                  {t.action && (
                    <span className="mt-1 inline-flex items-center gap-0.5 text-xs font-semibold opacity-80 group-hover:opacity-100">
                      {t.action} <ChevronRight className="w-3 h-3" />
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between px-4 py-2 border-t border-stone-200 text-xs text-stone-500">
            <span>{live ? "Live from your sensors" : "Sensors offline"}</span>
            <button
              onClick={() => setIndex((i) => i + 1)}
              className="inline-flex items-center gap-1 font-medium text-[#4f7f25] hover:underline"
            >
              <RefreshCw className="w-3 h-3" /> Next tip
            </button>
          </div>
        </div>
      )}

      <div className="flex items-end gap-2">
        {!open && !hidden && (
          <button
            onClick={() => (tip.go ? go(tip) : setOpen(true))}
            title={tip.action ? `${tip.action} →` : undefined}
            className={`hidden sm:block max-w-64 text-left text-sm font-medium px-4 py-2.5 rounded-full bg-white shadow-lg border-2 transition ${
              tip.level === "warn" ? "border-amber-400 text-amber-800" : "border-[#7cb342] text-[#1f3324]"
            }`}
          >
            {tip.text}
          </button>
        )}
        <button
          onClick={() => {
            setOpen((o) => !o);
            setHidden(false);
          }}
          onDoubleClick={() => setHidden((h) => !h)}
          className="robot-float shrink-0 drop-shadow-xl hover:scale-105 transition-transform"
          aria-label="Open HydroSense helper"
          title="Sprout, your HydroSense helper"
        >
          <Robot />
        </button>
      </div>
    </div>
  );
}
