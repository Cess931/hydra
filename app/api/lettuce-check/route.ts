import { NextResponse } from "next/server";
import { z } from "zod";
import { currentFarmer } from "../../lib/farmer-session";
import { isAdmin } from "../../lib/admin-auth";
import { findBySystemId } from "../../lib/farmers";
import { PLANT_NAMES, type HealthGuess, type LettuceBox, type PlantType } from "../../lib/lettuce";
import { hourlyLimit } from "../../lib/rate-limit";

// Healthy / unhealthy lettuce detection with the Roboflow model "lettuce-spagy/2"
// (dataset: universe.roboflow.com/lettuce-cf8vd/lettuce-spagy, MIT licence).
// Healthy / unhealthy for the whole picture with the farm's own model "hydrosense-lettuce/1"
// (trained on the photos in the farm's Roboflow workspace).
// Plant type (lettuce, basil or water spinach) with the farm's own model "hydrosense-plant-type-yweik/1"
// (basil photos from universe.roboflow.com/workspacek/plant-classification-wmonx, CC BY 4.0).
// Needs ROBOFLOW_API_KEY on the server.
export const maxDuration = 30;

const MODEL_URL = "https://serverless.roboflow.com/lettuce-spagy/2";
const HEALTH_MODEL_URL = "https://serverless.roboflow.com/hydrosense-lettuce/1";
const PLANT_MODEL_URL = "https://serverless.roboflow.com/hydrosense-plant-type-yweik/1";
const MIN_CONFIDENCE = 0.4;
const PREFIX = "data:image/jpeg;base64,";

const Body = z.object({
  image: z.string().max(1_500_000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/),
  systemId: z.string().max(40).optional(), // used only when an admin is viewing a farm
});
const ModelReply = z.object({
  image: z.object({ width: z.number().positive(), height: z.number().positive() }),
  predictions: z.array(
    // x and y are the centre of the box, in pixels
    z.object({ class: z.string(), confidence: z.number(), x: z.number(), y: z.number(), width: z.number(), height: z.number() }),
  ),
});

const HealthReply = z.object({ top: z.string(), confidence: z.number() });
// Single-label classifiers answer with a list of { class, confidence }; multi-label ones with a map by class name
const PlantReply = z.object({
  predictions: z.union([
    z.array(z.object({ class: z.string(), confidence: z.number() })),
    z.record(z.string(), z.object({ confidence: z.number() })),
  ]),
});

const overLimit = hourlyLimit(60);
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  const key = process.env.ROBOFLOW_API_KEY;
  if (!key) return fail("The lettuce check is not set up yet.", 503);
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail("That picture can't be checked. Try another one.", 400);
  // The signed-in farmer, or the admin looking at a farmer's Plant Monitoring (Farm View)
  const farmer =
    (await currentFarmer()) ??
    (body.data.systemId && (await isAdmin()) ? await findBySystemId(body.data.systemId) : null);
  if (!farmer) return fail("Please log out and scan your QR badge again to use the lettuce check.", 401);
  if (overLimit(farmer.systemId)) return fail("You've reached the limit for this hour. Please try again later.", 429);

  const ask = async (url: string) => {
    const res = await fetch(`${url}?confidence=${MIN_CONFIDENCE}&disable_active_learning=true`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: body.data.image.slice(PREFIX.length),
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) throw new Error(`Roboflow answered ${res.status}`);
    return res.json();
  };
  // All models look at the same picture at once; if an extra one fails, the box model's answer still shows
  const optional = <T,>(name: string, url: string, read: (reply: unknown) => T | null) =>
    ask(url).then(read, (err) => {
      console.error(`lettuce-check ${name}:`, err instanceof Error ? err.message : err);
      return null;
    });
  const plantPromise = optional("plant type", PLANT_MODEL_URL, plantType);
  const healthPromise = optional("farm model", HEALTH_MODEL_URL, healthGuess);

  try {
    const { image, predictions } = ModelReply.parse(await ask(MODEL_URL));
    const boxes: LettuceBox[] = predictions
      .filter((p) => p.confidence >= MIN_CONFIDENCE)
      .map((p) => ({
        healthy: p.class === "Healthy Lettuce",
        confidence: Math.round(p.confidence * 100),
        left: ((p.x - p.width / 2) / image.width) * 100,
        top: ((p.y - p.height / 2) / image.height) * 100,
        width: (p.width / image.width) * 100,
        height: (p.height / image.height) * 100,
      }));
    const [plant, health] = await Promise.all([plantPromise, healthPromise]);
    return NextResponse.json({ boxes, plant, health });
  } catch (err) {
    console.error("lettuce-check:", err instanceof Error ? err.message : err);
    return fail("The lettuce check didn't answer. Please try again.", 502);
  }
}

/** The most likely plant type, or null if the reply is not what we expect */
function plantType(reply: unknown): PlantType | null {
  const parsed = PlantReply.safeParse(reply);
  if (!parsed.success) return null;
  const { predictions } = parsed.data;
  const scoreOf = (name: string) =>
    Array.isArray(predictions) ? predictions.find((p) => p.class === name)?.confidence : predictions[name]?.confidence;
  let best: PlantType | null = null;
  for (const name of PLANT_NAMES) {
    const confidence = Math.round((scoreOf(name) ?? 0) * 100);
    if (!best || confidence > best.confidence) best = { name, confidence };
  }
  return best;
}

function healthGuess(reply: unknown): HealthGuess | null {
  const parsed = HealthReply.safeParse(reply);
  if (!parsed.success || !["healthy", "unhealthy"].includes(parsed.data.top)) return null;
  return { healthy: parsed.data.top === "healthy", confidence: Math.round(parsed.data.confidence * 100) };
}
