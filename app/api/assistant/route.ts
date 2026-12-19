import Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { NextResponse } from "next/server";
import { z } from "zod";
import { HELPER_TARGETS, type AssistantEvent } from "../../lib/assistant";
import { ecGrade, EC_OPTIMAL } from "../../lib/ec-grade";
import { currentFarmer } from "../../lib/farmer-session";
import { readPlantData } from "../../lib/plant-data";
import { hourlyLimit } from "../../lib/rate-limit";
import { latestReading, series } from "../../lib/sensor-history";
import { tempGrade } from "../../lib/temp-grade";
import { MAX_TANK_CM, waterGrade } from "../../lib/water-grade";
import { liveSystemFor } from "../../lib/shared-kit";

// Sprout: a Claude agent that looks up this farmer's own readings before it answers.
// Needs ANTHROPIC_API_KEY on the server. Without it the dashboard shows Sprout's checklist only.
export const maxDuration = 60;

const MODEL = "claude-opus-5-5";
const MAX_PER_HOUR = 30; // each message costs money
const configured = () => Boolean(process.env.ANTHROPIC_API_KEY);

const SYSTEM = `You are Sprout, the assistant inside HydroSense, an IoT hydroponics monitoring dashboard. You help a farmer who grows lettuce and other leafy greens and who may not be technical.

Look up the data with your tools before saying anything about the farmer's water or plants, and use the numbers they return. A reading marked "no valid reading" means the sensor is not working: say so, and never estimate the missing value. If data is old, say how old.

Targets for leafy greens: pH 5.5-6.5, water temperature 18-22 °C, EC ${EC_OPTIMAL}, water 4-7 cm below the level sensor in the 8 in (20.32 cm) tank, about 5.2-6.4 in of water; under 4 cm is too full (max 6.5-7 in); a larger distance means less water.

The pH and EC sensors use default calibration, so treat their values as approximate. Before the farmer adds pH Up, pH Down or nutrients, have them confirm with a test strip or a meter, add a small amount, mix, wait and measure again. The leaf scan judges colour only; it cannot identify a disease.

You can only read data and open pages. You cannot control pumps, change settings or send messages, so don't offer to.

Answer in the language the farmer writes in (English, Tagalog or Taglish), in plain words, usually 2 to 4 short sentences. For steps, use a short numbered list. Write plain text without Markdown symbols. Stay on hydroponics, this dashboard and its sensors; for anything else, say briefly that you can't help with it.`;

const Body = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(4000) }))
    .min(1)
    .max(20),
});

const overLimit = hourlyLimit(MAX_PER_HOUR); // the hard limit is the spend limit in the Claude Console

async function currentReadings(systemId: string) {
  const r = await latestReading(liveSystemFor(systemId)); // every account shows the shared kit's sensors
  if (!r) return { status: "No readings have ever been received from the ESP32." };
  const ageSeconds = Math.round((Date.now() - new Date(r.created_at).getTime()) / 1000);
  const invalid = (volts: number | null | undefined) =>
    volts == null ? "no valid reading" : `no valid reading (sensor signal ${volts} V: ${volts < 0.17 ? "no signal, check wires, power and probe" : "too high, check wiring"})`;
  const water = r.water_distance ?? null;
  return {
    sensors: ageSeconds < 60 ? "online" : "offline, these are the last known values",
    age_seconds: ageSeconds,
    ph: r.ph === null ? invalid(r.ph_voltage) : { value: r.ph, status: r.ph < 5.5 ? "low" : r.ph > 6.5 ? "high" : "in range" },
    water_temperature_c: r.temp === null ? "no valid reading" : { value: r.temp, status: tempGrade(r.temp).label, advice: tempGrade(r.temp).action },
    ec_ms_cm: r.ec == null ? invalid(r.ec_voltage) : { value: r.ec, status: ecGrade(r.ec).label, advice: ecGrade(r.ec).message },
    water_distance_cm:
      water === null
        ? "no valid reading"
        : water > MAX_TANK_CM
          ? `no valid reading (${water} cm is farther than the tank, so the sensor is not pointing at the water)`
          : { value: water, status: waterGrade(water).label, advice: waterGrade(water).message },
  };
}

function toolsFor(systemId: string, send: (e: AssistantEvent) => void) {
  return [
    betaZodTool({
      name: "get_current_readings",
      description: "The latest pH, water temperature, EC and water level from this farmer's sensors, with a status for each and how old the data is. Use it for any question about the water now.",
      inputSchema: z.object({}),
      eager_input_streaming: true,
      run: async () => {
        send({ type: "status", text: "Checking your sensors" });
        return JSON.stringify(await currentReadings(systemId));
      },
    }),
    betaZodTool({
      name: "get_sensor_history",
      description: "15-minute averages of pH, water temperature, EC and water distance for the last hours. Use it for trends, changes and comparisons over time. null means there were not enough valid readings in that period.",
      inputSchema: z.object({ hours: z.number().int().min(1).max(24).describe("How many hours back to look") }),
      eager_input_streaming: true,
      run: async ({ hours }) => {
        send({ type: "status", text: `Reading the last ${hours} hour${hours > 1 ? "s" : ""}` });
        const points = await series(liveSystemFor(systemId), hours);
        return JSON.stringify(
          points.map((p) => ({
            time: new Date(p.t).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "short", timeStyle: "short" }),
            ph: p.ph, temp_c: p.temp, ec: p.ec, water_distance_cm: p.water,
          })),
        );
      },
    }),
    betaZodTool({
      name: "get_plant_health",
      description: "Results of the most recent leaf scans from the plant camera: health score, share of green, yellow and brown leaf area, and time. level \"none\" means no plant was in the picture, so its other numbers mean nothing.",
      inputSchema: z.object({}),
      eager_input_streaming: true,
      run: async () => {
        send({ type: "status", text: "Checking the leaf scans" });
        const { readings } = await readPlantData(systemId, { readings: 10, snapshots: 0 });
        if (!readings.length) return "No leaf scans yet. They are taken while Plant Monitoring is open with the camera live.";
        return JSON.stringify(
          readings.slice(-10).map((r) => ({
            hours_ago: Math.round((Date.now() - r.t) / 360_000) / 10,
            level: r.level, health: r.health, green_pct: r.greenPct, yellow_pct: r.yellowPct, brown_pct: r.brownPct, plant_in_view_pct: r.coverage,
          })),
        );
      },
    }),
    betaZodTool({
      name: "open_page",
      description: "Offer the farmer a button that opens a dashboard page: water = water charts and targets, plant = leaf analysis, cameras = live plant camera, alerts = current alerts, reports = reports. Use it when the farmer asks to see something, or when a page clearly helps with your answer.",
      inputSchema: z.object({ page: z.enum(HELPER_TARGETS) }),
      eager_input_streaming: true,
      run: async ({ page }) => {
        send({ type: "open", page });
        return "A button to open that page is now shown under your answer.";
      },
    }),
  ];
}

// Can this visitor chat?
export async function GET() {
  const ready = configured();
  return NextResponse.json({ ready, signedIn: ready && Boolean(await currentFarmer()) }, { headers: { "Cache-Control": "no-store" } });
}

// One chat turn. Replies with one JSON event per line (see AssistantEvent).
export async function POST(request: Request) {
  if (!configured()) return NextResponse.json({ error: "Sprout's AI chat is not set up yet." }, { status: 503 });
  const farmer = await currentFarmer();
  if (!farmer) return NextResponse.json({ error: "Please sign in again with your QR badge to chat." }, { status: 401 });
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success || body.data.messages.at(-1)?.role !== "user") return NextResponse.json({ error: "Please type a shorter message." }, { status: 400 });
  if (overLimit(farmer.systemId)) return NextResponse.json({ error: "You've reached the chat limit for this hour. Please try again later." }, { status: 429 });

  const history = body.data.messages.slice(body.data.messages.findIndex((m) => m.role === "user"));
  const abort = new AbortController();
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: AssistantEvent) => {
        if (!abort.signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      };
      try {
        const runner = new Anthropic().beta.messages.toolRunner(
          {
            model: MODEL,
            max_tokens: 8000,
            max_iterations: 6,
            output_config: { effort: "low" }, // short chat answers: keeps replies quick and cheap
            betas: ["server-side-fallback-2026-07-01"],
            fallbacks: "default",
            system: SYSTEM,
            tools: toolsFor(farmer.systemId, send),
            messages: history,
            stream: true,
            thread: false, // short chats: send the whole conversation, nothing kept between requests
          },
          { signal: abort.signal },
        );
        let answered = false;
        for await (const turn of runner) {
          for await (const event of turn) {
            if (event.type === "content_block_start" && event.content_block.type === "text" && answered) send({ type: "text", text: "\n\n" });
            if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
              answered = true;
              send({ type: "text", text: event.delta.text });
            }
          }
          const message = await turn.finalMessage();
          if (message.stop_reason === "refusal") {
            send({ type: "error", text: "I can't help with that one. Try asking about your water or plants." });
            answered = true;
            break;
          }
          if (message.stop_reason === "max_tokens") break; // never run a cut-off tool call
        }
        if (!answered) send({ type: "error", text: "I couldn't finish that answer. Please try again." });
      } catch (err) {
        if (abort.signal.aborted) return;
        console.error("assistant:", err instanceof Error ? err.message : err);
        const text =
          err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError
            ? "Sprout's AI key is not working. Please tell your admin."
            : err instanceof Anthropic.RateLimitError
              ? "Sprout is busy. Please try again in a minute."
              : "I couldn't answer just now. Please try again.";
        send({ type: "error", text });
      } finally {
        if (!abort.signal.aborted) controller.close();
      }
    },
    cancel: () => abort.abort(), // the farmer closed the chat: stop paying for the answer
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
