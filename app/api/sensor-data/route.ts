import { NextResponse, after } from "next/server";
import { findBySystemId } from "../../lib/farmers";
import { cameraAllowed, cameraKeyMatches } from "../../lib/camera-key";
import { db } from "../../lib/supabase";
import { memory, series, type Reading } from "../../lib/sensor-history";
import { OFFLINE_AFTER_MS, checkSensorsOffline } from "../../lib/auto-alerts";

// Live water readings from the ESP32 dev kit (pH on GPIO35, DS18B20 temp on GPIO4, TDS/EC on GPIO32, ultrasonic level on GPIO5/18).
// POST (ESP32): ?systemId=HS-XXXXXX&key=...  JSON { ph, temp, ec, phVoltage, ecVoltage, waterLevel, waterDistance, pump?, pumpNote? } (ec in mS/cm, level in %, distance in cm, pump true = running)
// GET (dashboard): ?systemId=HS-XXXXXX  -> { latest, history }


// Readings older than 7 days are deleted (the ESP32 uploads every second, ~86,400 rows a day per system).
// Runs after the response, at most once an hour per server instance.
const KEEP_MS = 7 * 24 * 3600_000;
let lastCleanup = 0;
function scheduleCleanup(sb: NonNullable<ReturnType<typeof db>>) {
  if (Date.now() - lastCleanup < 3600_000) return;
  lastCleanup = Date.now();
  after(async () => {
    const { error } = await sb
      .from("sensor_readings")
      .delete()
      .lt("created_at", new Date(Date.now() - KEEP_MS).toISOString());
    if (error) {
      lastCleanup = 0; // try again on the next upload
      console.error("sensor_readings cleanup failed:", error.message);
    }
  });
}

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
  // An empty pH pin reads ~0.14 V on the ESP32, which older firmware sent as "pH 14"; ~3.1 V = over range
  if (row.ph_voltage !== null && (row.ph_voltage < 0.17 || row.ph_voltage > 3.05)) row.ph = null;
  const ecRow = { ec: num(body.ec, 0, 20), ec_voltage: num(body.ecVoltage, 0, 5) };
  const waterRow = { water_level: num(body.waterLevel, 0, 100), water_distance: num(body.waterDistance, 0, 600) };
  const hasWater = waterRow.water_distance !== null;
  // Refill pump (XY-MOS): only firmware with a pump sends it
  const pumpRow =
    typeof body.pump === "boolean"
      ? { pump: body.pump, pump_note: typeof body.pumpNote === "string" ? body.pumpNote.slice(0, 80) : null }
      : null;
  if (row.ph === null && row.temp === null && ecRow.ec === null && !hasWater) return NextResponse.json({ error: "Send ph, temp, ec and/or waterDistance." }, { status: 400 });

  const sb = db();
  if (!sb) {
    const list = memory.get(systemId) ?? [];
    list.push({ ...row, ...ecRow, ...waterRow, ...pumpRow, created_at: new Date().toISOString() });
    memory.set(systemId, list.slice(-500));
    return NextResponse.json({ ok: true });
  }
  // PGRST204 = a column doesn't exist yet (supabase/*.sql not run): still save the other readings
  const attempts = [
    ...(pumpRow ? [{ ...row, ...ecRow, ...waterRow, ...pumpRow }] : []), // pump columns: supabase/pump.sql
    ...(hasWater ? [{ ...row, ...ecRow, ...waterRow }] : []),
    { ...row, ...ecRow },
    row,
  ];
  let error = null;
  for (const values of attempts) {
    ({ error } = await sb.from("sensor_readings").insert(values));
    if (error?.code !== "PGRST204") break;
  }
  if (error) return NextResponse.json({ error: "Could not save reading." }, { status: 500 });
  scheduleCleanup(sb);
  return NextResponse.json({ ok: true });
}

const lastOfflineCheck = new Map<string, number>(); // at most one offline check a minute per system

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const systemId = params.get("systemId") ?? "";
  if (!cameraAllowed(systemId)) return NextResponse.json({ latest: null, history: [] });
  const limit = Math.min(Number(params.get("limit")) || 60, 500);
  const hours = Math.min(Number(params.get("hours")) || 0, 168);
  if (hours) return NextResponse.json({ series: await series(systemId, hours) }, { headers: { "Cache-Control": "no-store" } });

  let rows: Reading[] = [];
  const sb = db();
  if (!sb) rows = [...(memory.get(systemId) ?? [])].reverse().slice(0, limit);
  else {
    const { data } = await sb
      .from("sensor_readings")
      .select("*")
      .eq("system_id", systemId)
      .order("created_at", { ascending: false })
      .limit(limit);
    rows = data ?? [];
  }
  // Dashboard open and the ESP32 went quiet: email now instead of waiting for the schedule
  const lastAt = rows[0] ? new Date(rows[0].created_at).getTime() : 0;
  if (Date.now() - lastAt > OFFLINE_AFTER_MS && Date.now() - (lastOfflineCheck.get(systemId) ?? 0) > 60_000) {
    lastOfflineCheck.set(systemId, Date.now());
    after(async () => {
      const farmer = await findBySystemId(systemId);
      if (farmer) await checkSensorsOffline(farmer).catch((e) => console.error("offline auto-alert failed:", e));
    });
  }
  return NextResponse.json(
    // ageMs: measured with the server's clock, so a viewer whose phone clock is wrong still sees live readings
    { latest: rows[0] ?? null, ageMs: lastAt ? Date.now() - lastAt : null, history: rows.reverse() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
