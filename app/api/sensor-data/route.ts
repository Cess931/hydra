import { NextResponse, after } from "next/server";
import { findBySystemId } from "../../lib/farmers";
import { cameraAllowed, cameraKeyMatches } from "../../lib/camera-key";
import { db } from "../../lib/supabase";
import { MAX_TANK_CM } from "../../lib/water-grade";

// Live water readings from the ESP32 dev kit (pH on GPIO35, DS18B20 temp on GPIO4, TDS/EC on GPIO32, ultrasonic level on GPIO5/18).
// POST (ESP32): ?systemId=HS-XXXXXX&key=...  JSON { ph, temp, ec, phVoltage, ecVoltage, waterLevel, waterDistance } (ec in mS/cm, level in %, distance in cm)
// GET (dashboard): ?systemId=HS-XXXXXX  -> { latest, history }

type Reading = {
  ph: number | null;
  temp: number | null;
  ec?: number | null; // missing until supabase/ec.sql has been run
  ph_voltage: number | null;
  ec_voltage?: number | null;
  water_level?: number | null; // missing until supabase/water-level.sql has been run
  water_distance?: number | null;
  created_at: string;
};
const memory = new Map<string, Reading[]>(); // local dev without Supabase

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
  if (row.ph === null && row.temp === null && ecRow.ec === null && !hasWater) return NextResponse.json({ error: "Send ph, temp, ec and/or waterDistance." }, { status: 400 });

  const sb = db();
  if (!sb) {
    const list = memory.get(systemId) ?? [];
    list.push({ ...row, ...ecRow, ...waterRow, created_at: new Date().toISOString() });
    memory.set(systemId, list.slice(-500));
    return NextResponse.json({ ok: true });
  }
  // PGRST204 = a column doesn't exist yet (supabase/*.sql not run): still save the other readings
  const attempts = [...(hasWater ? [{ ...row, ...ecRow, ...waterRow }] : []), { ...row, ...ecRow }, row];
  let error = null;
  for (const values of attempts) {
    ({ error } = await sb.from("sensor_readings").insert(values));
    if (error?.code !== "PGRST204") break;
  }
  if (error) return NextResponse.json({ error: "Could not save reading." }, { status: 500 });
  scheduleCleanup(sb);
  return NextResponse.json({ ok: true });
}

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
  return NextResponse.json(
    { latest: rows[0] ?? null, history: rows.reverse() },
    { headers: { "Cache-Control": "no-store" } },
  );
}

// Averages per time bucket (15 min for 24 h) for the trend chart.
// Buckets with only a few valid readings are left empty: they are noise from a loose wire, not a trend.
const MIN_READINGS = 30;
async function series(systemId: string, hours: number) {
  const since = new Date(Date.now() - hours * 3600_000).toISOString();
  let rows: Reading[] = [];
  const sb = db();
  if (!sb) rows = (memory.get(systemId) ?? []).filter((r) => r.created_at >= since);
  else {
    // The ESP32 uploads every second (~86,400 rows a day); Supabase returns at most 1000 rows
    // per request, so fetch the pages in parallel, 10 at a time.
    const countOf = (column: string) =>
      sb
        .from("sensor_readings")
        .select(column, { count: "exact", head: true })
        .eq("system_id", systemId)
        .gte("created_at", since);
    // Newest column first: ec and water_distance are missing until their supabase/*.sql files have been run
    let columns = "ph,temp,ec,water_distance,created_at";
    let counted = await countOf("water_distance");
    if (counted.error) {
      columns = "ph,temp,ec,created_at";
      counted = await countOf("ec");
    }
    if (counted.error) {
      columns = "ph,temp,created_at";
      counted = await countOf("created_at");
    }
    const count = counted.count;
    const pages = Math.min(Math.ceil((count ?? 0) / 1000), 200);
    const page = (i: number) =>
      sb
        .from("sensor_readings")
        .select(columns)
        .eq("system_id", systemId)
        .gte("created_at", since)
        .order("created_at", { ascending: true })
        .range(i * 1000, i * 1000 + 999)
        .then(({ data }) => (data ?? []) as unknown as Reading[]);
    for (let i = 0; i < pages; i += 10) {
      const batch = await Promise.all(Array.from({ length: Math.min(10, pages - i) }, (_, k) => page(i + k)));
      rows = rows.concat(...batch);
    }
  }
  const bucketMs = Math.max(1, Math.round(hours / 24)) * 15 * 60_000;
  const buckets = new Map<number, { ph: number[]; temp: number[]; ec: number[]; water: number[] }>();
  for (const r of rows) {
    const k = Math.floor(new Date(r.created_at).getTime() / bucketMs) * bucketMs;
    const b = buckets.get(k) ?? { ph: [], temp: [], ec: [], water: [] };
    if (r.ph !== null) b.ph.push(Number(r.ph));
    if (r.temp !== null) b.temp.push(Number(r.temp));
    if (r.ec != null) b.ec.push(Number(r.ec));
    if (r.water_distance != null && Number(r.water_distance) <= MAX_TANK_CM) b.water.push(Number(r.water_distance)); // farther = a wall, not the water
    buckets.set(k, b);
  }
  const avg = (a: number[]) => (a.length >= MIN_READINGS ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 100) / 100 : null);
  return [...buckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([t, b]) => ({ t: new Date(t).toISOString(), ph: avg(b.ph), temp: avg(b.temp), ec: avg(b.ec), water: avg(b.water), count: b.ph.length + b.temp.length }));
}
