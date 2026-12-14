// Lettuce check result: shared by the dashboard and /api/lettuce-check

/** One lettuce the model found. The box is in % of the picture. */
export type LettuceBox = { healthy: boolean; confidence: number; left: number; top: number; width: number; height: number };

export type LettuceVerdict = "healthy" | "unhealthy" | "unsure";

/** The model often misses healthy lettuce, so finding nothing means "unsure", never "healthy" */
export function verdictFor(boxes: LettuceBox[]): LettuceVerdict {
  if (!boxes.length) return "unsure";
  return boxes.some((b) => !b.healthy) ? "unhealthy" : "healthy";
}
