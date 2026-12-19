// Lettuce check result: shared by the dashboard and /api/lettuce-check

/** One lettuce the model found. The box is in % of the picture. */
export type LettuceBox = { healthy: boolean; confidence: number; left: number; top: number; width: number; height: number };

export type LettuceVerdict = "healthy" | "unhealthy" | "unsure";

/** Whole-picture answer from the farm's own model "hydrosense-lettuce/1" (trained on 832 photos) */
export type HealthGuess = { healthy: boolean; confidence: number };
/** The farm model is sure of healthy plants at this level; below it, it does not decide alone */
export const HEALTH_MIN_CONFIDENCE = 90;

/**
 * Two models, each strong where the other is weak:
 * - the box model (lettuce-spagy/2) catches wilted lettuce well but often finds nothing on healthy lettuce
 * - the farm model recognises healthy lettuce well but missed some wilted plants in testing
 * So "unhealthy" from either one wins, and "healthy" needs a sure farm model or a healthy box.
 */
export function verdictFor(boxes: LettuceBox[], health: HealthGuess | null = null): LettuceVerdict {
  if (boxes.some((b) => !b.healthy)) return "unhealthy";
  if (health && !health.healthy && health.confidence >= 60) return "unhealthy";
  if (boxes.length) return "healthy";
  if (health?.healthy && health.confidence >= HEALTH_MIN_CONFIDENCE) return "healthy";
  return "unsure";
}

/**
 * Plant type from the farm's own Roboflow model "hydrosense-plant-type-yweik/2", trained on ~360 photos of each
 * (210 originals + kit-camera-style copies and real kit-camera scans):
 * the farm's water spinach, lettuce (farm photos + Universe), and basil (plant-classification by workspacek, CC BY 4.0).
 * The names match the model's class names.
 */
export const PLANT_NAMES = ["lettuce", "basil", "water_spinach"] as const;
export type PlantName = (typeof PLANT_NAMES)[number];
/** It always picks one of its names, even for a picture with no plant, so below this it is "not sure" */
export const PLANT_MIN_CONFIDENCE = 90;
export type PlantType = { name: PlantName; confidence: number };
