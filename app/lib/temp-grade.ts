// Water temperature grading for hydroponic leafy greens (nutrient solution).
// Optimal 18-22 C; too hot is the bigger risk (less oxygen, root rot / Pythium).

export type TempGradeKey = "cold" | "optimal" | "acceptable" | "warning" | "critical";

export type TempGrade = {
  key: TempGradeKey;
  label: string;
  range: string;
  meaning: string;
  action: string;
  dot: string; // dot colour
  badge: string; // badge classes
  ok: boolean; // no attention needed
};

export const TEMP_GRADES: TempGrade[] = [
  {
    key: "cold",
    label: "Too cold",
    range: "Below 15°C",
    meaning: "Roots take up nutrients slowly, growth stalls.",
    action: "Warm slightly, or use a water heater in cool areas.",
    dot: "bg-sky-500",
    badge: "bg-sky-100 text-sky-800 border-sky-300",
    ok: false,
  },
  {
    key: "acceptable",
    label: "Acceptable",
    range: "15–18°C",
    meaning: "Fine short-term, but watch the trend.",
    action: "Keep an eye on it; warm slightly if it keeps dropping.",
    dot: "bg-yellow-400",
    badge: "bg-yellow-100 text-yellow-800 border-yellow-300",
    ok: true,
  },
  {
    key: "optimal",
    label: "Optimal",
    range: "18–22°C",
    meaning: "Best oxygen levels and nutrient uptake.",
    action: "Keep monitoring.",
    dot: "bg-[#7cb342]",
    badge: "bg-[#7cb342]/20 text-[#4f7f25] border-[#7cb342]/30",
    ok: true,
  },
  {
    key: "acceptable",
    label: "Acceptable",
    range: "22–24°C",
    meaning: "Fine short-term, but watch the trend.",
    action: "Start cooling or shading if it's rising.",
    dot: "bg-yellow-400",
    badge: "bg-yellow-100 text-yellow-800 border-yellow-300",
    ok: true,
  },
  {
    key: "warning",
    label: "Warning",
    range: "24–26°C",
    meaning: "Oxygen drops and root disease risk goes up.",
    action: "Cool the reservoir and add aeration.",
    dot: "bg-orange-500",
    badge: "bg-orange-100 text-orange-800 border-orange-300",
    ok: false,
  },
  {
    key: "critical",
    label: "Critical",
    range: "Above 26°C",
    meaning: "High risk of root rot, wilting, nutrient problems.",
    action: "Act now: cool the water, replace part of the solution, increase aeration.",
    dot: "bg-red-500",
    badge: "bg-red-100 text-red-800 border-red-300",
    ok: false,
  },
];

export function tempGrade(c: number): TempGrade {
  if (c < 15) return TEMP_GRADES[0];
  if (c < 18) return TEMP_GRADES[1];
  if (c <= 22) return TEMP_GRADES[2];
  if (c <= 24) return TEMP_GRADES[3];
  if (c <= 26) return TEMP_GRADES[4];
  return TEMP_GRADES[5];
}
