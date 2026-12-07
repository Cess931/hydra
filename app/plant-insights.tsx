"use client";

import { useEffect, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, CheckCircle2, Droplets, Eye, Leaf, ScanSearch, Sprout } from "lucide-react";
import { analyzeLeaves, diagnose, healthScore, type LeafResult, type PlantNeed } from "./lib/leaf-analysis";

const INTERVAL_MS = 10000;

const SEVERITY: Record<PlantNeed["severity"], { label: string; cls: string }> = {
  ok: { label: "Good", cls: "bg-[#7cb342]/15 text-[#4f7f25] border-[#7cb342]/40" },
  low: { label: "Watch", cls: "bg-yellow-300/10 text-amber-600 border-yellow-300/30" },
  medium: { label: "Soon", cls: "bg-orange-400/10 text-orange-600 border-orange-400/30" },
  high: { label: "Urgent", cls: "bg-red-500/10 text-red-600 border-red-400/40" },
};

const NEED_ICON: Record<PlantNeed["id"], React.ReactNode> = {
  water: <Droplets className="w-5 h-5" />,
  nutrients: <Sprout className="w-5 h-5" />,
  damage: <AlertTriangle className="w-5 h-5" />,
  visibility: <Eye className="w-5 h-5" />,
  healthy: <CheckCircle2 className="w-5 h-5" />,
};

/**
 * Analyzes the live camera image every 10 seconds and shows what the plant needs.
 * `getFrame` returns the current camera image element (or null when offline).
 */
export default function PlantInsights({
  live,
  getFrame,
  readings,
}: {
  live: boolean;
  getFrame: () => HTMLImageElement | null;
  readings: { t: number; health: number; exactDryness: number }[]; // this account's saved history
}) {
  const [result, setResult] = useState<LeafResult | null>(null);
  const [showOverlay, setShowOverlay] = useState(false);

  useEffect(() => {
    if (!live) return;
    function run() {
      const img = getFrame();
      if (!img?.naturalWidth) return;
      try {
        const r = analyzeLeaves(img, img.naturalWidth, img.naturalHeight);
        setResult(r);
      } catch {
        // frame not readable yet
      }
    }
    const first = setTimeout(run, 1500); // give the stream a moment
    const timer = setInterval(() => document.visibilityState === "visible" && run(), INTERVAL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [live, getFrame]);

  const score = result ? healthScore(result) : null;
  const needs = result ? diagnose(result) : [];
  const scoreColor =
    score === null ? "text-stone-600/60" : score >= 85 ? "text-[#4f7f25]" : score >= 65 ? "text-amber-600" : score >= 40 ? "text-orange-600" : "text-red-600";

  const chartData = readings.slice(-120).map((h) => ({
    time: new Date(h.t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    Health: h.health,
    Dryness: Math.round(h.exactDryness),
  }));

  return (
    <div className="p-4 rounded-2xl bg-white border border-[#a3c585]/20 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ScanSearch className="w-4 h-4 text-[#4f7f25]" />
          <h3 className="text-xs font-bold text-[#1f3324] tracking-wide uppercase">Live Plant Analysis</h3>
        </div>
        <span className="text-[10px] text-stone-600/50">
          {live
            ? result
              ? `Updated ${new Date(result.analyzedAt).toLocaleTimeString()} · every ${INTERVAL_MS / 1000}s`
              : "Analyzing..."
            : "Waiting for camera"}
        </span>
      </div>

      {!result ? (
        <div className="py-8 flex flex-col items-center gap-2 text-center text-stone-800/60">
          <Leaf className="w-7 h-7 text-[#4f7f25]" />
          <p className="text-xs max-w-xs">
            {live ? "Reading the plant from the camera..." : "Plant analysis starts automatically when the camera is live."}
          </p>
        </div>
      ) : (
        <>
          {/* Score + breakdown */}
          <div className="grid gap-3 sm:grid-cols-[auto_1fr] items-center">
            <div className="flex items-center gap-4 pr-2">
              <div className="relative w-20 h-20">
                <svg viewBox="0 0 36 36" className="w-20 h-20 -rotate-90">
                  <circle cx="18" cy="18" r="15.5" fill="none" stroke="rgba(31,51,36,0.1)" strokeWidth="3" />
                  <circle
                    cx="18"
                    cy="18"
                    r="15.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeDasharray={`${((score ?? 0) / 100) * 97.4} 97.4`}
                    className={scoreColor}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className={`text-xl font-extrabold font-mono ${scoreColor}`}>{score ?? "—"}</span>
                  <span className="text-[8px] uppercase tracking-wider text-stone-600/50">Health</span>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: "Healthy", value: result.greenPct, dot: "bg-[#7cb342]" },
                { label: "Yellowing", value: result.yellowPct, dot: "bg-yellow-300" },
                { label: "Dried", value: result.brownPct, dot: "bg-red-400" },
              ].map((b) => (
                <div key={b.label} className="p-2.5 rounded-xl bg-white border border-stone-200 shadow-sm">
                  <div className="flex items-center gap-1.5 text-[10px] text-stone-600/70">
                    <span className={`w-2 h-2 rounded-full ${b.dot}`} />
                    {b.label}
                  </div>
                  <div className="text-base font-bold text-[#1f3324] font-mono">{b.value}%</div>
                </div>
              ))}
            </div>
          </div>

          {/* What the plant needs */}
          <div className="space-y-2">
            <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-stone-600/40">What your plant needs</div>
            {needs.map((n) => (
              <div key={n.id} className="flex gap-3 p-3 rounded-xl bg-white border border-stone-200 shadow-sm">
                <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${SEVERITY[n.severity].cls}`}>
                  {NEED_ICON[n.id]}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-[#1f3324]">{n.title}</span>
                    <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${SEVERITY[n.severity].cls}`}>
                      {SEVERITY[n.severity].label}
                    </span>
                  </div>
                  <div className="text-xs text-stone-800/70 mt-0.5">{n.reason}</div>
                  <div className="text-xs text-stone-900 mt-1">→ {n.action}</div>
                </div>
              </div>
            ))}
          </div>

          {/* Highlighted view */}
          <div>
            <button
              onClick={() => setShowOverlay((v) => !v)}
              className="text-[11px] font-semibold text-[#4f7f25] hover:underline"
            >
              {showOverlay ? "Hide" : "Show"} highlighted leaves
            </button>
            {showOverlay && (
              <div className="mt-2 rounded-xl overflow-hidden border border-stone-200 bg-black">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={result.overlay} alt="Highlighted leaf areas" className="w-full max-h-80 object-contain" />
                <div className="px-3 py-1.5 text-[10px] text-stone-600/60">Amber = yellowing · Red = dried · Dimmed = not plant</div>
              </div>
            )}
          </div>
        </>
      )}

      {/* History */}
      {chartData.length > 1 && (
        <div>
          <div className="flex items-center justify-between mb-2">
            <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-stone-600/40">Plant history (your account)</div>
            <div className="flex gap-3 text-[10px] text-stone-600/60">
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#7cb342]" /> Health
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-orange-400" /> Dryness %
              </span>
            </div>
          </div>
          <div className="h-40">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 5, right: 5, left: -25, bottom: 0 }}>
                <defs>
                  <linearGradient id="gHealth" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#7cb342" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#7cb342" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gDry" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#fb923c" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="#fb923c" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(31,51,36,0.08)" />
                <XAxis dataKey="time" tick={{ fill: "#6b7a5e", fontSize: 10 }} minTickGap={30} />
                <YAxis domain={[0, 100]} tick={{ fill: "#6b7a5e", fontSize: 10 }} />
                <Tooltip
                  contentStyle={{ background: "#ffffff", border: "1px solid rgba(124,179,66,0.35)", borderRadius: 8, fontSize: 12 }}
                  labelStyle={{ color: "#4a5a44" }}
                />
                <Area type="monotone" dataKey="Health" stroke="#7cb342" fill="url(#gHealth)" strokeWidth={2} />
                <Area type="monotone" dataKey="Dryness" stroke="#fb923c" fill="url(#gDry)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <p className="text-[10px] text-stone-600/40 leading-relaxed">
        Based on leaf color (green, yellow, brown). Keep the camera pointed at the leaves with good light. Yellow or brown
        pots, soil or walls in view can affect results.
      </p>
    </div>
  );
}
