"use client";

import { EC_OPTIMAL, ecGrade } from "./lib/ec-grade";
import { waterGrade } from "./lib/water-grade";
import { useCallback, useEffect, useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Activity, Download, Droplets, FileText, Leaf, Printer, Thermometer, TrendingDown, TrendingUp, Zap } from "lucide-react";

type Bucket = {
  start: number;
  count: number;
  avgHealth: number;
  minHealth: number;
  maxHealth: number;
  avgDryness: number;
  avgGreen: number;
  avgYellow: number;
  avgBrown: number;
};
type Report = {
  from: number;
  to: number;
  total: number;
  summary: Omit<Bucket, "start"> | null;
  levels: Record<"healthy" | "mild" | "moderate" | "severe" | "none", number>;
  daily: Bucket[];
  hourly: Bucket[];
  worst: { t: number; health: number; dryness: number } | null;
  best: { t: number; health: number; dryness: number } | null;
};
type Sensors = { pH: number | null; temp: number | null; ec: number | null; waterDistance: number | null };
type SensorPoint = { time: string; pH: number | null; temp: number | null; ec: number | null };
type User = { name: string; email: string; systemId: string };

const RANGES = [
  { days: 1, label: "Today" },
  { days: 7, label: "Last 7 days" },
  { days: 30, label: "Last 30 days" },
] as const;

const LEVEL_STYLE = {
  healthy: { label: "Healthy", color: "#7cb342" },
  mild: { label: "Mild dryness", color: "#fde047" },
  moderate: { label: "Moderate", color: "#fb923c" },
  severe: { label: "Severe", color: "#f87171" },
  none: { label: "No plant in view", color: "#64748b" },
} as const;

const card = "p-4 rounded-2xl bg-white/90 border border-[#a3c585]/25 backdrop-blur-md shadow-lg";
const healthColor = (h: number) => (h >= 85 ? "#7cb342" : h >= 65 ? "#fde047" : h >= 40 ? "#fb923c" : "#f87171");
const fmtDay = (t: number) => new Date(t).toLocaleDateString([], { month: "short", day: "numeric" });
const fmtHour = (t: number) => new Date(t).toLocaleTimeString([], { hour: "numeric" });
const fmtFull = (t: number) => new Date(t).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

function sensorStatus(key: keyof Sensors, v: number | null) {
  if (v === null) return { label: "No reading", cls: "text-stone-500" };
  if (key === "ec") {
    const g = ecGrade(v);
    return { label: g.label, cls: g.ok ? "text-[#4f7f25]" : "text-orange-600" };
  }
  if (key === "waterDistance") {
    const g = waterGrade(v);
    return { label: g.label, cls: g.text };
  }
  const ok = key === "pH" ? v >= 5.5 && v <= 6.5 : v >= 18 && v <= 26;
  return ok ? { label: "Normal", cls: "text-[#4f7f25]" } : { label: "Check", cls: "text-orange-600" };
}

export default function ReportsView({
  user,
  sensors,
  sensorHistory,
}: {
  user: User;
  sensors: Sensors;
  sensorHistory: SensorPoint[];
}) {
  const [days, setDays] = useState<1 | 7 | 30>(7);
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        `/api/plant-report-data?systemId=${encodeURIComponent(user.systemId)}&days=${days}&tz=${new Date().getTimezoneOffset()}`,
      );
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Could not load report.");
      setReport(d);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load report.");
    } finally {
      setLoading(false);
    }
  }, [user.systemId, days]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const s = report?.summary ?? null;
  const series = report ? (days === 1 ? report.hourly : report.daily) : [];
  const chartData = series.map((b) => ({
    label: days === 1 ? fmtHour(b.start) : fmtDay(b.start),
    Health: b.avgHealth,
    Dryness: b.avgDryness,
  }));
  const trend =
    series.length >= 2 ? Math.round((series[series.length - 1].avgHealth - series[0].avgHealth) * 10) / 10 : null;
  const levelData = report
    ? (Object.keys(LEVEL_STYLE) as (keyof typeof LEVEL_STYLE)[]).map((k) => ({
        name: LEVEL_STYLE[k].label,
        value: report.levels[k] ?? 0,
        color: LEVEL_STYLE[k].color,
      }))
    : [];
  const avg = (f: (p: SensorPoint) => number | null) => {
    const values = sensorHistory.map(f).filter((v): v is number => v !== null);
    return values.length ? Math.round((values.reduce((a, v) => a + v, 0) / values.length) * 100) / 100 : null;
  };

  function exportCsv() {
    if (!report) return;
    const rows = [
      ["HydroSense plant report"],
      ["Farmer", user.name],
      ["System ID", user.systemId],
      ["Period", `${fmtFull(report.from)} - ${fmtFull(report.to)}`],
      [],
      [days === 1 ? "Hour" : "Day", "Readings", "Avg health", "Min health", "Max health", "Avg dryness %", "Green %", "Yellow %", "Brown %"],
      ...series.map((b) => [
        days === 1 ? new Date(b.start).toLocaleString() : new Date(b.start).toLocaleDateString(),
        b.count,
        b.avgHealth,
        b.minHealth,
        b.maxHealth,
        b.avgDryness,
        b.avgGreen,
        b.avgYellow,
        b.avgBrown,
      ]),
      [],
      ["Current sensors", "pH", sensors.pH, "Temp °C", sensors.temp, "EC mS/cm", sensors.ec, "Water distance cm", sensors.waterDistance],
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `hydrosense-report-${user.systemId}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4 animate-fadeIn hydra-report">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 py-2">
        <div>
          <h2 className="text-lg font-bold text-[#1f3324] flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#4f7f25]" /> Reports
          </h2>
          <p className="text-xs text-stone-600/60">
            {user.name} · {user.systemId}
            {report && ` · ${fmtFull(report.from)} – ${fmtFull(report.to)}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <div className="flex rounded-xl border border-stone-200 overflow-hidden">
            {RANGES.map((r) => (
              <button
                key={r.days}
                onClick={() => setDays(r.days)}
                className={`px-3 h-9 text-xs font-semibold transition ${
                  days === r.days ? "bg-[#7cb342] text-[#22392a]" : "text-stone-600/70 hover:bg-stone-500/5"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <button
            onClick={exportCsv}
            disabled={!report?.total}
            className="h-9 px-3 rounded-xl border border-stone-200 text-stone-800 text-xs font-semibold flex items-center gap-1.5 hover:bg-stone-500/5 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            onClick={() => window.print()}
            className="h-9 px-3 rounded-xl border border-stone-200 text-stone-800 text-xs font-semibold flex items-center gap-1.5 hover:bg-stone-500/5"
          >
            <Printer className="w-3.5 h-3.5" /> Print / PDF
          </button>
        </div>
      </div>

      {error && <div className="p-3 rounded-xl bg-red-500/10 border border-red-400/30 text-red-700 text-xs">{error}</div>}

      {/* Plant summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: "Average health",
            value: s ? String(Math.round(s.avgHealth)) : "—",
            sub: s ? `min ${s.minHealth} · max ${s.maxHealth}` : "no data",
            icon: <Leaf className="w-5 h-5" />,
            color: s ? healthColor(s.avgHealth) : "#a8b59a",
          },
          {
            label: "Average dryness",
            value: s ? `${Math.round(s.avgDryness)}%` : "—",
            sub: s ? `yellow ${s.avgYellow}% · brown ${s.avgBrown}%` : "no data",
            icon: <Activity className="w-5 h-5" />,
            color: "#fb923c",
          },
          {
            label: "Health trend",
            value: trend === null ? "—" : `${trend > 0 ? "+" : ""}${trend}`,
            sub: trend === null ? "need 2+ periods" : trend >= 0 ? "improving" : "getting worse",
            icon: trend !== null && trend < 0 ? <TrendingDown className="w-5 h-5" /> : <TrendingUp className="w-5 h-5" />,
            color: trend === null ? "#a8b59a" : trend >= 0 ? "#7cb342" : "#f87171",
          },
          {
            label: "Snapshots analyzed",
            value: report ? String(report.total) : "—",
            sub: report ? `${report.levels.none} without plant in view` : "",
            icon: <FileText className="w-5 h-5" />,
            color: "#b5cf8a",
          },
        ].map((c) => (
          <div key={c.label} className={card}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-stone-600/70">{c.label}</span>
              <span style={{ color: c.color }}>{c.icon}</span>
            </div>
            <div className="mt-2 text-2xl font-extrabold font-mono" style={{ color: c.color }}>
              {loading ? "…" : c.value}
            </div>
            <div className="text-[10px] text-stone-600/50 mt-0.5">{c.sub}</div>
          </div>
        ))}
      </div>

      {/* Health over time */}
      <div className={card}>
        <h3 className="text-xs font-bold text-[#1f3324] tracking-wide mb-3">
          Plant health over time <span className="text-stone-600/50 font-normal">({days === 1 ? "by hour" : "by day"})</span>
        </h3>
        {chartData.length === 0 ? (
          <p className="text-xs text-stone-600/50 py-10 text-center">
            {loading ? "Loading…" : "No Snapshot AI data in this period. Keep Plant Monitoring open with the camera live."}
          </p>
        ) : (
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(31,51,36,0.08)" />
                <XAxis dataKey="label" tick={{ fill: "#6b7a5e", fontSize: 10 }} minTickGap={20} />
                <YAxis domain={[0, 100]} tick={{ fill: "#6b7a5e", fontSize: 10 }} />
                <Tooltip contentStyle={{ background: "#ffffff", border: "1px solid rgba(124,179,66,0.35)", borderRadius: 8, fontSize: 12 }} />
                <Area type="monotone" dataKey="Health" stroke="#7cb342" fill="#7cb342" fillOpacity={0.15} strokeWidth={2} />
                <Area type="monotone" dataKey="Dryness" stroke="#fb923c" fill="#fb923c" fillOpacity={0.12} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Condition breakdown */}
        <div className={card}>
          <h3 className="text-xs font-bold text-[#1f3324] tracking-wide mb-3">Plant condition breakdown</h3>
          {report?.total ? (
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={levelData} layout="vertical" margin={{ top: 0, right: 10, left: 10, bottom: 0 }}>
                  <XAxis type="number" tick={{ fill: "#6b7a5e", fontSize: 10 }} allowDecimals={false} />
                  <YAxis type="category" dataKey="name" width={110} tick={{ fill: "#c9d4b8", fontSize: 11 }} />
                  <Tooltip
                    cursor={{ fill: "rgba(31,51,36,0.05)" }}
                    contentStyle={{ background: "#ffffff", border: "1px solid rgba(124,179,66,0.35)", borderRadius: 8, fontSize: 12 }}
                  />
                  <Bar dataKey="value" name="Snapshots" radius={[0, 6, 6, 0]} fill="#7cb342" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-xs text-stone-600/50 py-10 text-center">{loading ? "Loading…" : "No data in this period."}</p>
          )}
          {report && (report.best || report.worst) && (
            <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
              {report.best && (
                <div className="p-2 rounded-lg bg-white border border-stone-200 shadow-sm">
                  <div className="text-stone-600/60">Best reading</div>
                  <div className="text-[#1f3324] font-semibold">
                    Health {report.best.health} · {fmtFull(report.best.t)}
                  </div>
                </div>
              )}
              {report.worst && (
                <div className="p-2 rounded-lg bg-white border border-stone-200 shadow-sm">
                  <div className="text-stone-600/60">Worst reading</div>
                  <div className="text-[#1f3324] font-semibold">
                    Health {report.worst.health} · {fmtFull(report.worst.t)}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sensors */}
        <div className={card}>
          <h3 className="text-xs font-bold text-[#1f3324] tracking-wide mb-3">Water & environment</h3>
          <div className="grid grid-cols-2 gap-2">
            {[
              { key: "pH" as const, label: "pH", value: sensors.pH, unit: "", avg: avg((p) => p.pH), icon: <Droplets className="w-4 h-4" /> },
              { key: "temp" as const, label: "Temperature", value: sensors.temp, unit: "°C", avg: avg((p) => p.temp), icon: <Thermometer className="w-4 h-4" /> },
              { key: "ec" as const, label: "EC / TDS", value: sensors.ec, unit: "mS/cm", avg: avg((p) => p.ec), icon: <Zap className="w-4 h-4" /> },
              { key: "waterDistance" as const, label: "Water level", value: sensors.waterDistance, unit: "cm to water", avg: null, icon: <Activity className="w-4 h-4" /> },
            ].map((m) => {
              const st = sensorStatus(m.key, m.value);
              return (
                <div key={m.key} className="p-3 rounded-xl bg-white border border-stone-200 shadow-sm">
                  <div className="flex items-center gap-1.5 text-[11px] text-stone-600/70">
                    <span className="text-[#6b9a3d]">{m.icon}</span>
                    {m.label}
                  </div>
                  <div className="text-lg font-bold text-[#1f3324] font-mono mt-1">
                    {m.value ?? "--"} <span className="text-xs font-sans font-normal text-stone-600">{m.unit}</span>
                  </div>
                  <div className="flex justify-between text-[10px] mt-0.5">
                    <span className={st.cls}>{st.label}</span>
                    {m.avg !== null && <span className="text-stone-600/50">24h avg {m.avg}</span>}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-[10px] text-stone-600/40 mt-3">
            Targets: pH 5.5–6.5 · Temp 18–26 °C · EC {EC_OPTIMAL}. Readings are live while the
            ESP32 is online; &quot;--&quot; means no reading.
          </p>
        </div>
      </div>

      {/* Table */}
      <div className={card}>
        <h3 className="text-xs font-bold text-[#1f3324] tracking-wide mb-3">{days === 1 ? "Hourly" : "Daily"} summary</h3>
        {series.length === 0 ? (
          <p className="text-xs text-stone-600/50 py-6 text-center">{loading ? "Loading…" : "No data in this period."}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wider text-stone-600/50 border-b border-stone-200">
                  <th className="py-2 pr-3">{days === 1 ? "Hour" : "Day"}</th>
                  <th className="py-2 pr-3">Snapshots</th>
                  <th className="py-2 pr-3">Avg health</th>
                  <th className="py-2 pr-3">Min / Max</th>
                  <th className="py-2 pr-3">Dryness</th>
                  <th className="py-2 pr-3 hidden sm:table-cell">Green / Yellow / Brown</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {[...series].reverse().map((b) => (
                  <tr key={b.start} className="text-stone-900">
                    <td className="py-2 pr-3 whitespace-nowrap">{days === 1 ? fmtHour(b.start) : fmtDay(b.start)}</td>
                    <td className="py-2 pr-3 font-mono">{b.count}</td>
                    <td className="py-2 pr-3 font-mono font-bold" style={{ color: healthColor(b.avgHealth) }}>
                      {Math.round(b.avgHealth)}
                    </td>
                    <td className="py-2 pr-3 font-mono">
                      {b.minHealth} / {b.maxHealth}
                    </td>
                    <td className="py-2 pr-3 font-mono">{Math.round(b.avgDryness)}%</td>
                    <td className="py-2 pr-3 font-mono hidden sm:table-cell">
                      {b.avgGreen}% / {b.avgYellow}% / {b.avgBrown}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
