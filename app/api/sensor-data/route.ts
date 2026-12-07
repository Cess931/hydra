import { NextResponse } from "next/server";
import { findBySystemId } from "../../lib/farmers";
import { cameraAllowed, cameraKeyMatches } from "../../lib/camera-key";
import { db } from "../../lib/supabase";

// Live water readings from the ESP32 dev kit (pH on GPIO34, DS18B20 temp on GPIO4).
// POST (ESP32): ?systemId=HS-XXXXXX&key=...  JSON { ph, temp, phVoltage }
// GET (dashboard): ?systemId=HS-XXXXXX  -> { latest, history }

type Reading = { ph: number | null; temp: number | null; ph_voltage: number | null; created_at: string };
const memory = new Map<string, Reading[]>(); // local dev without Supabase

const num = (v: unknown, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? Math.round(v * 100) / 100 : null;

export async function POST(request: Request) {
  const params = new URL(request.url).searchParams;
  const systemId = params.get("systemId") ?? "";
  if (!cameraAllowed(systemId)) return NextResponse.json({ error: "Sensors not enabled for this system." }, { status: 403 });
  const farmer = await findBySystemId(systemId);
  if (!farmer || !cameraKeyMatches(farmer.token, params.get("key") ?? "")) {
    return NextResponse.json({ error: "Wrong device key." }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const row = {
    system_id: systemId,
    ph: num(body.ph, 0, 14),
    temp: num(body.temp, -20, 80),
    ph_voltage: num(body.phVoltage, 0, 5),
  };
  if (row.ph === null && row.temp === null) return NextResponse.json({ error: "Send ph and/or temp." }, { status: 400 });

  const sb = db();
  if (!sb) {
    const list = memory.get(systemId) ?? [];
    list.push({ ...row, created_at: new Date().toISOString() });
    memory.set(systemId, list.slice(-500));
    return NextResponse.json({ ok: true });
  }
  const { error } = await sb.from("sensor_readings").insert(row);
  if (error) return NextResponse.json({ error: "Could not save reading." }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const systemId = params.get("systemId") ?? "";
  if (!cameraAllowed(systemId)) return NextResponse.json({ latest: null, history: [] });
  const limit = Math.min(Number(params.get("limit")) || 60, 500);

  let rows: Reading[] = [];
  const sb = db();
  if (!sb) rows = [...(memory.get(systemId) ?? [])].reverse().slice(0, limit);
  else {
    const { data } = await sb
      .from("sensor_readings")
      .select("ph,temp,ph_voltage,created_at")
      .eq("system_id", systemId)
      .order("created_at", { ascending: false })
      .limit(limit);
    rows = data ?? [];
  }
  return NextResponse.json(
    { latest: rows[0] ?? null, history: rows.reverse() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
