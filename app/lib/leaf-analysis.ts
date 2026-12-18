// Leaf dryness analysis by color (runs in the browser, no AI service needed).
// Each pixel is classified in HSV space as healthy green, drying yellow,
// dried brown, or background. Dryness = (yellow + brown) / all leaf pixels.

export type LeafLevel = "healthy" | "mild" | "moderate" | "severe" | "none";

export type LeafResult = {
  dryness: number; // 0-100, rounded to the nearest 5
  exactDryness: number; // 0-100, one decimal
  greenPct: number; // share of leaf area
  yellowPct: number;
  brownPct: number;
  coverage: number; // % of the image that is plant
  level: LeafLevel;
  problem?: "dark" | "noise"; // picture can't be trusted: too dark, or camera static
  overlay: string; // jpeg data URL with dry areas highlighted
  analyzedAt: number;
};

export const LEVELS: Record<LeafLevel, { label: string; advice: string }> = {
  healthy: { label: "Healthy", advice: "Leaves look green and healthy. Keep the current routine." },
  mild: { label: "Mild dryness", advice: "A few leaves are starting to dry. Check water level and nutrient (EC)." },
  moderate: { label: "Moderate dryness", advice: "Noticeable drying. Check pump flow, pH and EC, and remove dead leaves." },
  severe: { label: "Severe dryness", advice: "Most leaves are drying. Inspect roots, water supply and temperature now." },
  none: { label: "No plant detected", advice: "Point the camera at the plant leaves and try again." },
};

export function levelFor(dryness: number, coverage: number): LeafLevel {
  if (coverage < 3) return "none";
  if (dryness < 10) return "healthy";
  if (dryness < 25) return "mild";
  if (dryness < 50) return "moderate";
  return "severe";
}

function rgbToHsv(r: number, g: number, b: number) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max ? d / max : 0, v: max };
}

type PixelClass = 0 | 1 | 2 | 3; // background, green, yellow, brown

function classify(r: number, g: number, b: number): PixelClass {
  const { h, s, v } = rgbToHsv(r, g, b);
  if (v < 0.12 || s < 0.18) return 0; // too dark / grey / white: background
  if (h >= 70 && h <= 170 && s >= 0.2 && v >= 0.15) return 1; // healthy green
  if (h >= 42 && h < 70 && s >= 0.3 && v >= 0.35) return 2; // yellowing (drying)
  if (h >= 10 && h < 42 && s >= 0.3 && v >= 0.15 && v <= 0.75) return 3; // brown (dried)
  return 0;
}

/** Analyze an image or video frame. Draws into an offscreen canvas. */
export function analyzeLeaves(source: CanvasImageSource, width: number, height: number): LeafResult {
  const scale = Math.min(1, 480 / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas not available");
  ctx.drawImage(source, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  const px = img.data;

  let green = 0;
  let yellow = 0;
  let brown = 0;
  let light = 0; // sum of brightness, to spot pictures taken in the dark
  let dryNext = 0; // dry pixels whose right-hand neighbour is dry too
  const cls = new Uint8Array(w * h);
  for (let i = 0; i < px.length; i += 4) {
    light += Math.max(px[i], px[i + 1], px[i + 2]);
    const c = classify(px[i], px[i + 1], px[i + 2]);
    cls[i / 4] = c;
    if (c === 1) {
      green++;
    } else if (c === 2) {
      yellow++;
      // highlight drying in amber
      px[i] = Math.round(px[i] * 0.35 + 255 * 0.65);
      px[i + 1] = Math.round(px[i + 1] * 0.35 + 190 * 0.65);
      px[i + 2] = Math.round(px[i + 2] * 0.35);
    } else if (c === 3) {
      brown++;
      // highlight dried in red
      px[i] = Math.round(px[i] * 0.35 + 255 * 0.65);
      px[i + 1] = Math.round(px[i + 1] * 0.35 + 40 * 0.65);
      px[i + 2] = Math.round(px[i + 2] * 0.35 + 40 * 0.65);
    } else if (c === 0) {
      // dim the background so the plant stands out
      px[i] *= 0.45;
      px[i + 1] *= 0.45;
      px[i + 2] *= 0.45;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Real dried leaves come in patches; camera static (dark or underpowered ESP32-CAM) is scattered dots
  for (let i = 0; i < cls.length; i++) if (cls[i] >= 2 && (i + 1) % w && cls[i + 1] >= 2) dryNext++;
  const dry = yellow + brown;
  const brightness = light / (w * h) / 255;
  const problem: LeafResult["problem"] = brightness < 0.15 ? "dark" : dry > 200 && dryNext / dry < 0.4 ? "noise" : undefined;

  const leaf = green + yellow + brown;
  const total = w * h;
  const pct = (n: number) => (leaf ? Math.round((n / leaf) * 1000) / 10 : 0);
  const exactDryness = leaf ? Math.round(((yellow + brown) / leaf) * 1000) / 10 : 0;
  const dryness = Math.min(100, Math.round(exactDryness / 5) * 5);
  const coverage = Math.round((leaf / total) * 1000) / 10;

  return {
    dryness,
    exactDryness,
    greenPct: pct(green),
    yellowPct: pct(yellow),
    brownPct: pct(brown),
    coverage,
    level: problem ? "none" : levelFor(exactDryness, coverage),
    problem,
    overlay: canvas.toDataURL("image/jpeg", 0.85),
    analyzedAt: Date.now(),
  };
}

export const LEAF_RESULT_KEY = "hydra-leaf-result";

// ---------------------------------------------------------------------------
// Plant needs: turn a leaf result into care recommendations
// ---------------------------------------------------------------------------
export type PlantNeed = {
  id: "water" | "nutrients" | "damage" | "visibility" | "healthy";
  title: string;
  severity: "ok" | "low" | "medium" | "high";
  reason: string;
  action: string;
};

export function healthScore(r: LeafResult) {
  if (r.level === "none") return null;
  // brown (dried) hurts more than yellow (drying)
  return Math.max(0, Math.round(100 - r.yellowPct * 0.8 - r.brownPct * 1.2));
}

export function diagnose(r: LeafResult): PlantNeed[] {
  if (r.level === "none") {
    return [
      {
        id: "visibility",
        title: "Can't see the plant",
        severity: "low",
        reason:
          r.problem === "dark"
            ? "The picture is too dark to judge the leaves."
            : r.problem === "noise"
              ? "The picture is mostly camera static (red speckles), not leaves."
              : `Only ${r.coverage}% of the picture looks like plant leaves.`,
        action:
          r.problem === "dark"
            ? "Turn on a light over the plants (or the camera's flash) and scan again."
            : r.problem === "noise"
              ? "Give the ESP32-CAM a solid 5V 2A supply and more light, then scan again."
              : "Point the camera at the leaves, closer, with good light.",
      },
    ];
  }

  const needs: PlantNeed[] = [];
  const sev = (v: number, m: number, h: number): PlantNeed["severity"] => (v >= h ? "high" : v >= m ? "medium" : "low");

  // Dried, brown, crispy leaves -> water stress
  if (r.brownPct >= 5) {
    needs.push({
      id: "water",
      title: "Needs water",
      severity: sev(r.brownPct, 12, 25),
      reason: `${r.brownPct}% of the leaves look brown and dried.`,
      action:
        "Check the water level and that the pump is running. Make sure roots are reaching the nutrient water.",
    });
  }

  // Yellowing without much browning -> nutrient deficiency (often nitrogen)
  if (r.yellowPct >= 8 && r.yellowPct > r.brownPct) {
    needs.push({
      id: "nutrients",
      title: "Possible nutrient deficiency",
      severity: sev(r.yellowPct, 15, 30),
      reason: `${r.yellowPct}% of the leaves are turning yellow.`,
      action: "Check EC (nutrient strength) and pH. Low EC or pH outside 5.5–6.5 often causes yellow leaves.",
    });
  }

  // Lots of drying overall -> leaf damage / stress
  if (r.exactDryness >= 40) {
    needs.push({
      id: "damage",
      title: "Leaf damage / stress",
      severity: "high",
      reason: `${r.dryness}% of the leaf area is drying or dried.`,
      action: "Remove dead leaves, check temperature (ideal 18–26 °C) and look for pests on the underside of leaves.",
    });
  }

  if (!needs.length) {
    needs.push({
      id: "healthy",
      title: "Plant looks healthy",
      severity: "ok",
      reason: `${r.greenPct}% of the leaves are healthy green.`,
      action: "No action needed. Keep the current routine.",
    });
  }
  return needs;
}
