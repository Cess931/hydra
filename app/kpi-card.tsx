import type { LucideIcon } from "lucide-react";
import { DemoBadge } from "./demo-mode";

const COLORS = { blue: "bg-sky-400", yellow: "bg-yellow-300", green: "bg-[#7cb342]", orange: "bg-orange-400", red: "bg-red-400" };

/** Colour scale from `min`; each band runs up to its `to` value */
export type Scale = { min: number; bands: { to: number; color: keyof typeof COLORS }[] };

/** One reading at a glance: value, status, where it sits on its scale, and the target. Advice lives in Analytics and Alerts. */
export default function KpiCard({
  icon: Icon,
  label,
  value,
  unit,
  status,
  scale,
  marker = value,
  target,
  detail,
  demo = false,
}: {
  icon: LucideIcon;
  label: string;
  value: number | null;
  unit?: string;
  status: { label: string; badge: string; tip: string };
  scale: Scale;
  marker?: number | null; // null hides it, e.g. when the reading is not usable
  target: string;
  detail?: string;
  demo?: boolean; // this reading is a Demo mode sample: show the "Demo data" badge
}) {
  const max = scale.bands[scale.bands.length - 1].to;
  const percent = (v: number) => Math.min(98, Math.max(2, ((v - scale.min) / (max - scale.min)) * 100));
  return (
    <div className="p-3.5 rounded-2xl bg-white border border-[#a3c585]/30">
      <div className="flex items-center gap-2 text-xs font-medium text-stone-700">
        <Icon className="w-4 h-4 text-[#6b9a3d]" />
        {label}
        {demo && <DemoBadge className="ml-auto" />}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mt-1.5 mb-3">
        <span className="text-2xl font-bold text-[#1f3324] tabular-nums tracking-tight whitespace-nowrap">
          {value ?? "--"}
          {unit && <span className="ml-1 text-xs font-normal tracking-normal text-stone-600">{unit}</span>}
        </span>
        <span title={status.tip} className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${status.badge}`}>
          {status.label}
        </span>
      </div>
      <div className="relative" aria-hidden="true">
        <div className={`flex gap-0.5 h-1.5 rounded-full overflow-hidden ${marker === null ? "opacity-35" : ""}`}>
          {scale.bands.map((b, i) => (
            <span key={b.to} className={COLORS[b.color]} style={{ flexGrow: b.to - (i ? scale.bands[i - 1].to : scale.min), flexBasis: 0 }} />
          ))}
        </div>
        {marker !== null && (
          <span
            className="absolute top-1/2 w-3 h-3 rounded-full bg-[#1f3324] border-2 border-white shadow -translate-x-1/2 -translate-y-1/2 transition-all"
            style={{ left: `${percent(marker)}%` }}
          />
        )}
      </div>
      <div className="flex flex-wrap justify-between gap-x-2 mt-2 text-[10px] text-stone-600">
        <span>Target {target}</span>
        {detail && <span>{detail}</span>}
      </div>
    </div>
  );
}
