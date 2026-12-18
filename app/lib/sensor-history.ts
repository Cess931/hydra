// Saved ESP32 readings: shared by the dashboard API and the Sprout assistant (server only)
import { db } from "./supabase";
import { MAX_TANK_CM } from "./water-grade";

export type Reading = {
  ph: number | null;
  temp: number | null;
  ec?: number | null; // missing until supabase/ec.sql has been run
  ph_voltage: number | null;
  ec_voltage?: number | null;
  water_level?: number | null; // missing until supabase/water-level.sql has been run
  water_distance?: number | null;
  pump?: boolean | null; // refill pump running; missing until supabase/pump.sql has been run
  pump_note?: string | null;
  created_at: string;
};
export const memory = new Map<string, Reading[]>(); // local dev without Supabase

export async function latestReading(systemId: string): Promise<Reading | null> {
  const sb = db();
  if (!sb) return memory.get(systemId)?.at(-1) ?? null;
  const { data } = await sb.from("sensor_readings").select("*").eq("system_id", systemId).order("created_at", { ascending: false }).limit(1);
  return (data?.[0] as Reading | undefined) ?? null;
}

// Averages per time bucket (15 min for 24 h) for the trend chart.
// Buckets with only a few valid readings are left empty: they are noise from a loose wire, not a trend.
const MIN_READINGS = 30;
export async function series(systemId: string, hours: number) {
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
