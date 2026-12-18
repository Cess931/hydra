import { NextResponse, after } from "next/server";
import { checkPlantRisk } from "../../lib/auto-alerts";
import { findBySystemId } from "../../lib/farmers";
import { SYSTEM_ID_RE, addPlantSnapshot, readPlantData, type PlantAnalysis } from "../../lib/plant-data";
import { liveSystemFor } from "../../lib/shared-kit";

const IMG_RE = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
const MAX_IMG = 400_000; // ~300 KB per image

// Scans are of the shared kit's camera, so every account reads and saves them under the kit (lib/shared-kit.ts).
// The signed-in account must exist; the kit's owner gets the drying-leaves emails.
async function farmerFor(systemId: string | null) {
  if (!systemId || !SYSTEM_ID_RE.test(systemId) || !(await findBySystemId(systemId))) return null;
  return findBySystemId(liveSystemFor(systemId));
}

// This farmer's saved plant data
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const farmer = await farmerFor(params.get("systemId"));
  if (!farmer) return NextResponse.json({ error: "Unknown account." }, { status: 404 });
  const n = Number(params.get("snapshots") ?? 12);
  const limit = Math.min(60, Math.max(0, Number.isFinite(n) ? n : 12));
  try {
    const data = await readPlantData(farmer.systemId, { readings: 1440, snapshots: limit });
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Could not load data." }, { status: 500 });
  }
}

// Save one Snapshot AI result to this farmer's account
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const farmer = await farmerFor(body?.systemId ?? null);
  if (!farmer) return NextResponse.json({ error: "Unknown account." }, { status: 404 });

  const { image, overlay, analysis } = body as { image: string; overlay: string; analysis: PlantAnalysis };
  if (
    typeof image !== "string" || !IMG_RE.test(image) || image.length > MAX_IMG ||
    typeof overlay !== "string" || !IMG_RE.test(overlay) || overlay.length > MAX_IMG ||
    !analysis || typeof analysis.health !== "number"
  ) {
    return NextResponse.json({ error: "Invalid snapshot." }, { status: 400 });
  }

  const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? Math.max(0, Math.min(100, v)) : 0);
  const levels = ["healthy", "mild", "moderate", "severe", "none"];
  const clean: PlantAnalysis = {
    health: num(analysis.health),
    dryness: num(analysis.dryness),
    exactDryness: num(analysis.exactDryness),
    greenPct: num(analysis.greenPct),
    yellowPct: num(analysis.yellowPct),
    brownPct: num(analysis.brownPct),
    coverage: num(analysis.coverage),
    level: (levels.includes(analysis.level) ? analysis.level : "none") as PlantAnalysis["level"],
  };

  try {
    const snap = await addPlantSnapshot(farmer.systemId, { image, overlay, analysis: clean });
    // Leaves drying? Email the farmer automatically (after the response, so saving stays fast)
    after(() => checkPlantRisk(farmer, clean, overlay).catch((e) => console.error("plant auto-alert failed:", e)));
    return NextResponse.json({ snapshot: snap });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Could not save snapshot." }, { status: 500 });
  }
}
