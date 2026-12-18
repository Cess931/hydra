"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Leaf,
  Loader2,
  Sparkles,
  Upload,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  LEVELS,
  analyzeLeaves,
  type LeafLevel,
  type LeafResult,
} from "./lib/leaf-analysis";

const LEVEL_STYLE: Record<
  LeafLevel,
  { text: string; bar: string; ring: string }
> = {
  healthy: {
    text: "text-[#4f7f25]",
    bar: "bg-[#7cb342]",
    ring: "border-[#7cb342]/60",
  },
  mild: {
    text: "text-amber-600",
    bar: "bg-yellow-300",
    ring: "border-yellow-300/60",
  },
  moderate: {
    text: "text-orange-600",
    bar: "bg-orange-400",
    ring: "border-orange-400/60",
  },
  severe: {
    text: "text-red-600",
    bar: "bg-red-400",
    ring: "border-red-400/60",
  },
  none: {
    text: "text-stone-600/70",
    bar: "bg-stone-200/40",
    ring: "border-stone-200",
  },
};

const AUTO_SECONDS = 60;
type Sensors = {
  pH: number | null;
  temp: number | null;
  ec: number | null;
  waterDistance: number | null;
};
type Farmer = { name: string; email: string; systemId: string };

export default function LeafHealth({
  user,
}: {
  user: Farmer;
  sensors?: Sensors; // passed by the dashboard; plant emails now read the sensors on the server
}) {
  const systemId = user.systemId;
  const [result, setResult] = useState<LeafResult | null>(null);
  const [hasData, setHasData] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [source, setSource] = useState<"camera" | "upload" | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const save = useCallback((r: LeafResult, from: "camera" | "upload") => {
    setResult(r);
    setSource(from);
  }, []);

  const lastSnapId = useRef<string | null>(null);
  const [history, setHistory] = useState<
    { t: number; health: number; exactDryness: number }[]
  >([]);

  // Load the latest Snapshot AI result saved to this account (taken every 10 seconds on Plant Monitoring)
  const loadLatest = useCallback(async () => {
    try {
      const d = await fetch(
        `/api/plant-data?systemId=${encodeURIComponent(systemId)}&snapshots=1`,
      ).then((r) => r.json());
      if (d.readings) setHistory(d.readings);
      const snap = d.snapshots?.[0];
      if (!snap) return;
      setHasData(true);
      if (snap.id === lastSnapId.current) return;
      lastSnapId.current = snap.id;
      const a = snap.analysis;
      const r: LeafResult = {
        dryness: a.dryness,
        exactDryness: a.exactDryness,
        greenPct: a.greenPct,
        yellowPct: a.yellowPct,
        brownPct: a.brownPct,
        coverage: a.coverage,
        level: a.level,
        overlay: snap.overlay,
        analyzedAt: snap.t,
      };
      setResult(r);
      setSource("camera");
    } catch {
      // keep current
    }
  }, [systemId]);

  useEffect(() => {
    const first = setTimeout(loadLatest, 0);
    const timer = setInterval(loadLatest, AUTO_SECONDS * 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [loadLatest]);

  function onUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    setError("");
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        save(analyzeLeaves(img, img.naturalWidth, img.naturalHeight), "upload");
      } catch {
        setError("Couldn't analyze that photo.");
      }
      URL.revokeObjectURL(url);
      setBusy(false);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setError("That file isn't a photo we can read.");
      setBusy(false);
    };
    img.src = url;
  }

  const level = result?.level ?? "none";
  const style = LEVEL_STYLE[level];
  const problem = result && "problem" in result ? result.problem : undefined;
  const info =
    problem === "dark"
      ? { label: "Too dark to judge", advice: "Turn on a light over the plants (or the camera's flash) and scan again." }
      : problem === "noise"
        ? { label: "Camera static", advice: "The picture is red speckles, not leaves. Give the ESP32-CAM a solid 5V 2A supply and more light." }
        : LEVELS[level];
  const healthy = level === "healthy";

  return (
    <div className="p-4 rounded-2xl bg-white border border-[#a3c585]/25 backdrop-blur-md shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#4f7f25]" />
          <h3 className="text-xs font-bold text-[#1f3324] tracking-wide">
            AI Leaf Dryness Analysis
          </h3>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={onUpload}
          />
          <button
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className="h-8 px-3 rounded-lg border border-stone-200 text-stone-800 text-[11px] font-semibold flex items-center gap-1.5 hover:bg-stone-500/5 disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" /> Upload photo
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-3 p-2.5 rounded-xl bg-red-500/10 border border-red-400/30 text-red-700 text-xs">
          {error}
        </div>
      )}

      {!result ? (
        <div className="py-10 flex flex-col items-center gap-3 text-center text-stone-800/70">
          {busy ? (
            <Loader2 className="w-7 h-7 animate-spin text-[#4f7f25]" />
          ) : (
            <Leaf className="w-7 h-7 text-[#4f7f25]" />
          )}
          <p className="text-xs max-w-xs">
            {busy
              ? "Analyzing leaves..."
              : "No Snapshot AI data yet for this account. Open Plant Monitoring with the camera live — a snapshot is saved every 10 seconds. Or upload a photo."}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-[220px_1fr]">
          {/* Highlighted image */}
          <div
            className={`relative self-start rounded-xl overflow-hidden border-2 ${style.ring} bg-black`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={result.overlay}
              alt="Leaf analysis"
              className="w-full aspect-video object-cover"
            />
            {busy && (
              <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-[#4f7f25]" />
              </div>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex items-end justify-between gap-3">
              <div>
                <div className="text-[11px] text-stone-600/70 font-medium">
                  Dried leaf level
                </div>
                <div
                  className={`text-4xl font-extrabold font-mono tracking-tight ${style.text}`}
                >
                  {level === "none" ? "—" : `${result.dryness}%`}
                </div>
                <div
                  className={`flex items-center gap-1.5 text-sm font-bold ${style.text}`}
                >
                  {healthy ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <AlertTriangle className="w-4 h-4" />
                  )}
                  {info.label}
                </div>
              </div>
              <div className="text-right text-[10px] text-stone-600/50 leading-relaxed">
                <div>Exact: {result.exactDryness}%</div>
                <div>Plant in view: {result.coverage}%</div>
                <div>
                  {source === "upload" ? "Uploaded photo" : "Snapshot AI"} ·{" "}
                  {new Date(result.analyzedAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </div>
              </div>
            </div>

            {/* Level scale */}
            <div>
              <div className="relative h-2.5 rounded-full overflow-hidden flex">
                <div className="h-full bg-[#7cb342]" style={{ width: "10%" }} />
                <div
                  className="h-full bg-yellow-300"
                  style={{ width: "15%" }}
                />
                <div
                  className="h-full bg-orange-400"
                  style={{ width: "25%" }}
                />
                <div className="h-full bg-red-400" style={{ width: "50%" }} />
              </div>
              {level !== "none" && (
                <div className="relative h-3">
                  <div
                    className="absolute -top-0.5 w-0 h-0 border-x-[5px] border-x-transparent border-b-[6px] border-b-white -translate-x-1/2"
                    style={{
                      left: `${Math.min(100, Math.max(0, result.exactDryness))}%`,
                    }}
                  />
                </div>
              )}
              <div className="flex justify-between text-[9px] text-stone-600/50 font-mono">
                <span>0%</span>
                <span>10%</span>
                <span>25%</span>
                <span>50%</span>
                <span>100%</span>
              </div>
            </div>

            {/* Breakdown */}
            {level !== "none" && (
              <div className="grid grid-cols-3 gap-2">
                {[
                  {
                    label: "Healthy green",
                    value: result.greenPct,
                    dot: "bg-[#7cb342]",
                  },
                  {
                    label: "Drying (yellow)",
                    value: result.yellowPct,
                    dot: "bg-yellow-300",
                  },
                  {
                    label: "Dried (brown)",
                    value: result.brownPct,
                    dot: "bg-red-400",
                  },
                ].map((b) => (
                  <div
                    key={b.label}
                    className="p-2 rounded-lg bg-white border border-stone-200 shadow-sm"
                  >
                    <div className="flex items-center gap-1.5 text-[10px] text-stone-600/70">
                      <span className={`w-2 h-2 rounded-full ${b.dot}`} />
                      {b.label}
                    </div>
                    <div className="text-sm font-bold text-[#1f3324] font-mono mt-0.5">
                      {b.value}%
                    </div>
                  </div>
                ))}
              </div>
            )}

            <p className="text-xs text-stone-800/80 leading-relaxed">
              {info.advice}
            </p>
            {history.length > 1 && (
              <div className="h-32 -ml-6">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={history.slice(-120).map((h) => ({
                      time: new Date(h.t).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      }),
                      Health: h.health,
                      Dryness: Math.round(h.exactDryness),
                    }))}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="rgba(31,51,36,0.08)"
                    />
                    <XAxis
                      dataKey="time"
                      tick={{ fill: "#6b7a5e", fontSize: 10 }}
                      minTickGap={30}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fill: "#6b7a5e", fontSize: 10 }}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "#ffffff",
                        border: "1px solid rgba(124,179,66,0.35)",
                        borderRadius: 8,
                        fontSize: 12,
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="Health"
                      stroke="#7cb342"
                      fill="#7cb342"
                      fillOpacity={0.15}
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="Dryness"
                      stroke="#fb923c"
                      fill="#fb923c"
                      fillOpacity={0.12}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
            <p className="text-[10px] text-stone-600/40">
              Highlighted: amber = drying, red = dried.{" "}
              {hasData
                ? "Latest Snapshot AI from Plant Monitoring (every 10 seconds)."
                : ""}{" "}
              Alerts are emailed and texted to you automatically when drying is found.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
