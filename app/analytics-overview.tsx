"use client";

import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, CheckCircle2, ChevronRight, Droplets, HelpCircle, Leaf, Waves } from "lucide-react";
import { MAX_TANK_CM } from "./lib/water-grade";

/** One thing the system checks. "none" = no valid reading, so it could not be checked. */
export type SystemCheck = {
  area: "water" | "plant";
  name: string;
  value: string;
  target: string;
  state: "good" | "warn" | "none";
  label: string;
  tip: string;
};

const STATE = {
  good: { icon: CheckCircle2, box: "bg-[#7cb342]/15 border-[#7cb342]/40 text-[#4f7f25]", badge: "bg-[#7cb342]/15 border-[#7cb342]/40 text-[#4f7f25]" },
  warn: { icon: AlertTriangle, box: "bg-amber-100 border-amber-300 text-amber-700", badge: "bg-amber-100 border-amber-300 text-amber-800" },
  none: { icon: HelpCircle, box: "bg-stone-100 border-stone-200 text-stone-500", badge: "bg-stone-100 border-stone-200 text-stone-600" },
};
const CARD = "p-4 rounded-2xl bg-white border border-[#a3c585]/25 shadow-lg";

function Badge({ check }: { check: SystemCheck }) {
  return <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${STATE[check.state].badge}`}>{check.label}</span>;
}

/** Overview tab: water and plant together, problems first */
export function AnalyticsOverview({ checks, onOpen }: { checks: SystemCheck[]; onOpen: (area: SystemCheck["area"]) => void }) {
  const warns = checks.filter((c) => c.state === "warn");
  const missing = checks.filter((c) => c.state === "none");
  const good = checks.length - warns.length - missing.length;
  const overall = warns.length ? "warn" : missing.length ? "none" : "good";
  const Icon = STATE[overall].icon;
  // One line of advice per problem: sensors that fail for the same reason share it
  const todo: { names: string[]; check: SystemCheck }[] = [];
  for (const c of [...warns, ...missing]) {
    const same = todo.find((t) => t.check.label === c.label && t.check.tip === c.tip);
    if (same) same.names.push(c.name);
    else todo.push({ names: [c.name], check: c });
  }

  return (
    <>
      <div className={`${CARD} flex items-center gap-4`}>
        <div className={`w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 ${STATE[overall].box}`}>
          <Icon className="w-6 h-6" />
        </div>
        <div>
          <h3 className="text-base font-bold text-[#1f3324]">
            {warns.length ? `${warns.length} ${warns.length === 1 ? "anomaly" : "anomalies"} detected` : good ? "No anomaly detected" : "Nothing to check right now"}
          </h3>
          <p className="text-xs text-stone-600">
            {good} of {checks.length} checks normal
            {missing.length > 0 && ` · ${missing.length} could not be checked`}
          </p>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        {(["water", "plant"] as const).map((area) => {
          const AreaIcon = area === "water" ? Droplets : Leaf;
          return (
            <button key={area} type="button" onClick={() => onOpen(area)} className={`${CARD} flex flex-col text-left hover:border-[#7cb342]/60 transition`}>
              <span className="flex items-center gap-2 mb-3 text-xs font-bold text-[#1f3324]">
                <AreaIcon className="w-4 h-4 text-[#4f7f25]" />
                {area === "water" ? "Water Quality" : "Plant Health"}
                <ChevronRight className="w-4 h-4 ml-auto text-stone-500" />
              </span>
              {checks
                .filter((c) => c.area === area)
                .map((c) => (
                  <span key={c.name} className="flex items-center justify-between gap-3 py-1.5 text-xs border-t border-stone-100">
                    <span className="text-stone-600">{c.name}</span>
                    <span className="flex items-center gap-2">
                      <span className="font-semibold text-[#1f3324] tabular-nums">{c.value}</span>
                      <Badge check={c} />
                    </span>
                  </span>
                ))}
            </button>
          );
        })}
      </div>

      {todo.length > 0 && (
        <div className={CARD}>
          <h3 className="text-xs font-bold text-[#1f3324] mb-2">What to do</h3>
          <ul>
            {todo.map(({ names, check: c }) => {
              const RowIcon = STATE[c.state].icon;
              return (
                <li key={c.name} className="flex items-start gap-3 py-2.5 border-t border-stone-100 first:border-0">
                  <span className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${STATE[c.state].box}`}>
                    <RowIcon className="w-4 h-4" />
                  </span>
                  <div>
                    <div className="text-xs font-bold text-[#1f3324]">
                      {names.join(", ")}: {c.label}
                    </div>
                    <p className="text-[11px] text-stone-600 leading-relaxed">{c.tip}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}

/** Water Quality tab: every water reading against its target */
export function ReadingsTable({ checks }: { checks: SystemCheck[] }) {
  return (
    <div className={CARD}>
      <h3 className="text-xs font-bold text-[#1f3324] mb-2 flex items-center gap-2">
        <Droplets className="w-4 h-4 text-[#4f7f25]" /> Readings vs Target
      </h3>
      <div className="overflow-x-auto">
        <table className="w-full text-[11px]">
          <thead>
            <tr className="text-left text-stone-500 border-b border-stone-200">
              {["Reading", "Now", "Target", "Status"].map((h) => (
                <th key={h} className="py-1.5 pr-3 font-semibold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {checks.map((c) => (
              <tr key={c.name} className="border-b border-stone-100 last:border-0">
                <td className="py-2 pr-3 font-semibold text-[#1f3324] whitespace-nowrap">{c.name}</td>
                <td className="py-2 pr-3 tabular-nums whitespace-nowrap">{c.value}</td>
                <td className="py-2 pr-3 text-stone-600 whitespace-nowrap">{c.target}</td>
                <td className="py-2"><Badge check={c} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Water Quality tab: 24-hour water level. The axis is flipped, so a higher line means more water. */
export function WaterLevelTrend({ points }: { points: { time: string; water: number }[] }) {
  const hasData = points.some((p) => !Number.isNaN(p.water));
  return (
    <div className={CARD}>
      <h3 className="text-xs font-bold text-[#1f3324] flex items-center gap-2">
        <Waves className="w-4 h-4 text-[#4f7f25]" /> Water Level <span className="text-stone-500 font-normal">(Last 24 Hours)</span>
      </h3>
      <p className="text-[11px] text-stone-600 mt-1 mb-3">Distance from the sensor down to the water, in cm. A higher line means more water.</p>
      {hasData ? (
        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#a3c585" strokeOpacity={0.35} />
              <XAxis dataKey="time" stroke="#6b7a5e" fontSize={10} tickLine={false} />
              <YAxis reversed stroke="#6b7a5e" fontSize={10} tickLine={false} width={34} domain={[0, (max: number) => Math.max(15, Math.ceil(max / 5) * 5)]} />
              <ReferenceArea y1={5} y2={8} fill="#7cb342" fillOpacity={0.18} label={{ value: "Good", position: "insideLeft", fontSize: 10, fill: "#4f7f25" }} />
              <Tooltip contentStyle={{ backgroundColor: "#ffffff", borderColor: "#a3c585", borderRadius: "8px", fontSize: "11px", color: "#1f3324" }} />
              <Line type="monotone" dataKey="water" name="Distance to water (cm)" stroke="#2b7fb8" strokeWidth={2} dot={{ r: 2 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="py-8 text-center text-xs text-stone-500">
          No usable water level readings yet. Anything over {MAX_TANK_CM} cm is left out, because the sensor is not facing the water.
        </p>
      )}
    </div>
  );
}
