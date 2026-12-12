// Reservoir water level grading (percent full)
export type WaterGrade = { label: string; message: string; badge: string; bar: string; ok: boolean };

const GRADES = {
  veryLow: { label: "Very low", message: "Refill now. The pump could run dry.", badge: "bg-red-100 text-red-800 border-red-300", bar: "bg-red-500", ok: false },
  low: { label: "Low", message: "Top up the reservoir soon.", badge: "bg-orange-100 text-orange-800 border-orange-300", bar: "bg-orange-500", ok: false },
  good: { label: "Good", message: "Enough water in the reservoir.", badge: "bg-[#7cb342]/20 text-[#4f7f25] border-[#7cb342]/30", bar: "bg-[#7cb342]", ok: true },
} satisfies Record<string, WaterGrade>;

export function waterGrade(percent: number): WaterGrade {
  if (percent < 20) return GRADES.veryLow;
  if (percent < 40) return GRADES.low;
  return GRADES.good;
}
