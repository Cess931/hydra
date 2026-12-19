// Reservoir water level, graded by the distance from the ultrasonic sensor down to the water.
// A bigger distance means less water.
export type WaterGrade = { label: string; range: string; message: string; badge: string; bar: string; text: string; ok: boolean };

const RED = { badge: "bg-red-100 text-red-800 border-red-300", bar: "bg-red-500", text: "text-red-600" };
const ORANGE = { badge: "bg-orange-100 text-orange-800 border-orange-300", bar: "bg-orange-500", text: "text-orange-600" };
const GREEN = { badge: "bg-[#7cb342]/20 text-[#4f7f25] border-[#7cb342]/30", bar: "bg-[#7cb342]", text: "text-[#4f7f25]" };

// Tank: 8 in (20.32 cm) tall, sensor at the rim. Good = 3-5 cm from the sensor (6.0-6.8 in of water), chosen by the farm.
// The HC-SR04 can't read reliably closer than ~3 cm, so under 3 cm counts as too full. Depth = 20.32 - distance.
export const TANK_HEIGHT_CM = 20.32;
const TOO_FULL: WaterGrade = { label: "Too full", range: "under 3 cm", message: "The water is almost at the sensor. Stop filling.", ...ORANGE, ok: false };
// A little past the tank floor; farther than this the sensor is measuring something other than the water
export const MAX_TANK_CM = 22;
const OUT_OF_RANGE: WaterGrade = { label: "Out of range", range: `over ${MAX_TANK_CM} cm`, message: "Check sensor position: point it straight down at the water.", ...ORANGE, ok: false };
/** Best to worst; also the colour scale on the dashboard card */
export const WATER_GRADES: WaterGrade[] = [
  { label: "Good", range: "3–5 cm", message: "Enough water in the reservoir.", ...GREEN, ok: true },
  { label: "Low", range: "6–8 cm", message: "Top up the reservoir soon.", ...ORANGE, ok: false },
  { label: "Very low", range: "9+ cm", message: "Refill now. The pump could run dry.", ...RED, ok: false },
];

export function waterGrade(distanceCm: number): WaterGrade {
  const cm = Math.round(distanceCm); // whole cm, so nothing falls between 8 and 9 or 10 and 11
  if (cm < 3) return TOO_FULL;
  if (cm <= 5) return WATER_GRADES[0];
  if (cm <= 8) return WATER_GRADES[1];
  if (cm > MAX_TANK_CM) return OUT_OF_RANGE;
  return WATER_GRADES[2];
}
