import { NextResponse } from "next/server";
import { z } from "zod";
import { currentFarmer } from "../../lib/farmer-session";
import type { LettuceBox } from "../../lib/lettuce";
import { hourlyLimit } from "../../lib/rate-limit";

// Healthy / unhealthy lettuce detection with the Roboflow model "lettuce-spagy/2"
// (dataset: universe.roboflow.com/lettuce-cf8vd/lettuce-spagy, MIT licence).
// Needs ROBOFLOW_API_KEY on the server.
export const maxDuration = 30;

const MODEL_URL = "https://serverless.roboflow.com/lettuce-spagy/2";
const MIN_CONFIDENCE = 0.4;
const PREFIX = "data:image/jpeg;base64,";

const Body = z.object({ image: z.string().max(1_500_000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/) });
const ModelReply = z.object({
  image: z.object({ width: z.number().positive(), height: z.number().positive() }),
  predictions: z.array(
    // x and y are the centre of the box, in pixels
    z.object({ class: z.string(), confidence: z.number(), x: z.number(), y: z.number(), width: z.number(), height: z.number() }),
  ),
});

const overLimit = hourlyLimit(60);
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  const key = process.env.ROBOFLOW_API_KEY;
  if (!key) return fail("The lettuce check is not set up yet.", 503);
  const farmer = await currentFarmer();
  if (!farmer) return fail("Please log out and scan your QR badge again to use the lettuce check.", 401);
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail("That picture can't be checked. Try another one.", 400);
  if (overLimit(farmer.systemId)) return fail("You've reached the limit for this hour. Please try again later.", 429);

  try {
    const res = await fetch(`${MODEL_URL}?confidence=${MIN_CONFIDENCE}&disable_active_learning=true`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: body.data.image.slice(PREFIX.length),
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) throw new Error(`Roboflow answered ${res.status}`);
    const { image, predictions } = ModelReply.parse(await res.json());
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
    return NextResponse.json({ boxes });
  } catch (err) {
    console.error("lettuce-check:", err instanceof Error ? err.message : err);
    return fail("The lettuce check didn't answer. Please try again.", 502);
  }
}
