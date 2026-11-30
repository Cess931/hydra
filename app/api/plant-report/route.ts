import { NextResponse } from "next/server";
import { sendPlantReport, type PlantReport } from "../../lib/alert-email";
import { logEmail } from "../../lib/email-log";

// Email the farmer their plant data (leaf dryness + sensors)
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as PlantReport | null;
  if (!body) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const result = await sendPlantReport({ ...body, to: String(body.to ?? "") });
  const dry = body.leaf ? `leaves ${body.leaf.dryness}% dry (${body.leaf.levelLabel})` : "plant report";
  await logEmail({
    to: String(body.to ?? ""),
    name: body.name,
    subject: `HydroSense: ${dry}`,
    kind: body.reason === "auto" ? "plant-auto" : "plant-manual",
    status: "error" in result ? "failed" : "sent",
    error: "error" in result ? result.error : undefined,
    resendId: "id" in result ? result.id : undefined,
  });
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ id: result.id });
}
