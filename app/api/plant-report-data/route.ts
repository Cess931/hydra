import { NextResponse } from "next/server";
import { findBySystemId } from "../../lib/farmers";
import { SYSTEM_ID_RE, buildPlantReport } from "../../lib/plant-data";

// Plant report for one farmer account: ?systemId=HS-XXXXXX&days=1|7|30&tz=-480
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const systemId = params.get("systemId") ?? "";
  if (!SYSTEM_ID_RE.test(systemId) || !(await findBySystemId(systemId))) {
    return NextResponse.json({ error: "Unknown account." }, { status: 404 });
  }
  const days = [1, 7, 30].includes(Number(params.get("days"))) ? Number(params.get("days")) : 7;
  const tz = Math.max(-840, Math.min(840, Number(params.get("tz")) || 0));
  try {
    return NextResponse.json(await buildPlantReport(systemId, days, tz));
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Could not build report." }, { status: 500 });
  }
}
