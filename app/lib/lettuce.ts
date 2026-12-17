// Lettuce check result: shared by the dashboard and /api/lettuce-check

/** One lettuce the model found. The box is in % of the picture. */
export type LettuceBox = { healthy: boolean; confidence: number; left: number; top: number; width: number; height: number };

export type LettuceVerdict = "healthy" | "unhealthy" | "unsure";

/** The model often misses healthy lettuce, so finding nothing means "unsure", never "healthy" */
export function verdictFor(boxes: LettuceBox[]): LettuceVerdict {
  if (!boxes.length) return "unsure";
  return boxes.some((b) => !b.healthy) ? "unhealthy" : "healthy";
}

/** Plant type from the Roboflow model "plant-classification-wmonx/1", which only knows these two */
export const PLANT_NAMES = ["lettuce", "basil"] as const;
export type PlantName = (typeof PLANT_NAMES)[number];
/** It always picks one of its two names, even for a picture with no plant, so below this it is "not sure" */
export const PLANT_MIN_CONFIDENCE = 90;
export type PlantType = { name: PlantName; confidence: number };
