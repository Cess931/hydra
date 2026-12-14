// Reservoir water level, graded by the distance from the ultrasonic sensor down to the water.
// A bigger distance means less water.
export type WaterGrade = { label: string; range: string; message: string; badge: string; bar: string; text: string; ok: boolean };

const RED = { badge: "bg-red-100 text-red-800 border-red-300", bar: "bg-red-500", text: "text-red-600" };
const ORANGE = { badge: "bg-orange-100 text-orange-800 border-orange-300", bar: "bg-orange-500", text: "text-orange-600" };
const GREEN = { badge: "bg-[#7cb342]/20 text-[#4f7f25] border-[#7cb342]/30", bar: "bg-[#7cb342]", text: "text-[#4f7f25]" };

const TOO_FULL: WaterGrade = { label: "Too full", range: "under 5 cm", message: "The water is very close to the sensor. Stop filling.", ...ORANGE, ok: false };
// Assumed deepest reservoir; change it for a bigger tank. Beyond it the sensor is probably measuring a wall or ceiling, not the water
export const MAX_TANK_CM = 50;
const OUT_OF_RANGE: WaterGrade = { label: "Out of range", range: `over ${MAX_TANK_CM} cm`, message: "Check sensor position: point it straight down at the water.", ...ORANGE, ok: false };
/** Best to worst; also the colour scale on the dashboard card */
export const WATER_GRADES: WaterGrade[] = [
  { label: "Good", range: "5–8 cm", message: "Enough water in the reservoir.", ...GREEN, ok: true },
  { label: "Low", range: "9–10 cm", message: "Top up the reservoir soon.", ...ORANGE, ok: false },
  { label: "Very low", range: "11+ cm", message: "Refill now. The pump could run dry.", ...RED, ok: false },
];

export function waterGrade(distanceCm: number): WaterGrade {
  const cm = Math.round(distanceCm); // whole cm, so nothing falls between 8 and 9 or 10 and 11
  if (cm < 5) return TOO_FULL;
  if (cm <= 8) return WATER_GRADES[0];
  if (cm <= 10) return WATER_GRADES[1];
  if (cm > MAX_TANK_CM) return OUT_OF_RANGE;
  return WATER_GRADES[2];
}
