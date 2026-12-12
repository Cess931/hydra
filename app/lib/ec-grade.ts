// EC (nutrient strength) grading, general hydroponic thresholds in mS/cm at 25 C.
// Leafy greens (lettuce, pechay) prefer about 0.8-1.6; fruiting plants (tomato, pepper) 2.0-3.5.

export type EcGrade = {
  label: string;
  range: string;
  message: string;
  badge: string; // badge classes
  ok: boolean; // no attention needed
};

const ORANGE = "bg-orange-100 text-orange-800 border-orange-300";
const YELLOW = "bg-yellow-100 text-yellow-800 border-yellow-300";
const GREEN = "bg-[#7cb342]/20 text-[#4f7f25] border-[#7cb342]/30";
const RED = "bg-red-100 text-red-800 border-red-300";

export const EC_OPTIMAL = "1.2–2.4 mS/cm";

const EC_GRADES: EcGrade[] = [
  { label: "Too low", range: "Below 0.8 mS/cm", message: "Nutrients very weak. Add nutrient mix.", badge: ORANGE, ok: false },
  { label: "Low", range: "0.8–1.2 mS/cm", message: "Slightly weak. Add a little nutrient mix.", badge: YELLOW, ok: false },
  { label: "Optimal", range: EC_OPTIMAL, message: "Nutrients are good.", badge: GREEN, ok: true },
  { label: "High", range: "2.4–3.0 mS/cm", message: "Strong. Add some plain water.", badge: ORANGE, ok: false },
  { label: "Too high", range: "Above 3.0 mS/cm", message: "Risk of root burn. Dilute with water now.", badge: RED, ok: false },
];

export function ecGrade(ec: number): EcGrade {
  if (ec < 0.8) return EC_GRADES[0];
  if (ec < 1.2) return EC_GRADES[1];
  if (ec <= 2.4) return EC_GRADES[2];
  if (ec <= 3.0) return EC_GRADES[3];
  return EC_GRADES[4];
}

/** TDS on the common 500 scale: ppm = EC (mS/cm) x 500 */
export const ecToPpm = (ec: number) => Math.round(ec * 500);
