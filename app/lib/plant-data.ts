// Per-farmer plant data (Snapshot AI pictures + readings).
// Supabase: tables "plant_readings" / "plant_snapshots" + private storage bucket "plant-snapshots".
// Fallback: data/plant/<systemId>.json for local development.
import { randomUUID } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { SNAPSHOT_BUCKET, db } from "./supabase";

export type PlantAnalysis = {
  health: number;
  dryness: number; // rounded to nearest 5
  exactDryness: number;
  greenPct: number;
  yellowPct: number;
  brownPct: number;
  coverage: number;
  level: "healthy" | "mild" | "moderate" | "severe" | "none";
};

export type PlantSnapshot = {
  id: string;
  t: number;
  image: string; // image URL (signed, private) or data URL
  overlay: string;
  analysis: PlantAnalysis;
};

export type PlantReading = { t: number } & PlantAnalysis;

type PlantFile = { readings: PlantReading[]; snapshots: PlantSnapshot[] };

export const SYSTEM_ID_RE = /^HS-[A-Z0-9-]{3,24}$/;

const DIR = path.join(process.cwd(), "data", "plant");
const MAX_READINGS = 5000;
const MAX_SNAPSHOTS = 60;
const SIGNED_URL_SECONDS = 60 * 60; // image links valid for 1 hour

function fileFor(systemId: string) {
  if (!SYSTEM_ID_RE.test(systemId)) throw new Error("Invalid system ID");
  return path.join(DIR, `${systemId}.json`);
}

const toDb = (a: PlantAnalysis) => ({
  health: a.health,
  dryness: a.dryness,
  exact_dryness: a.exactDryness,
  green_pct: a.greenPct,
  yellow_pct: a.yellowPct,
  brown_pct: a.brownPct,
  coverage: a.coverage,
  level: a.level,
});

type AnalysisRow = ReturnType<typeof toDb> & { taken_at: string };

const fromDb = (r: AnalysisRow): PlantAnalysis => ({
  health: r.health,
  dryness: r.dryness,
  exactDryness: r.exact_dryness,
  greenPct: r.green_pct,
  yellowPct: r.yellow_pct,
  brownPct: r.brown_pct,
  coverage: r.coverage,
  level: r.level as PlantAnalysis["level"],
});

export async function readPlantData(
  systemId: string,
  limits: { readings?: number; snapshots?: number } = {},
): Promise<PlantFile> {
  if (!SYSTEM_ID_RE.test(systemId)) return { readings: [], snapshots: [] };
  const maxReadings = limits.readings ?? 1440;
  const maxSnaps = limits.snapshots ?? 12;
  const sb = db();

  if (sb) {
    const [readingsRes, snapsRes] = await Promise.all([
      sb
        .from("plant_readings")
        .select("*")
        .eq("system_id", systemId)
        .order("taken_at", { ascending: false })
        .limit(maxReadings),
      maxSnaps > 0
        ? sb
            .from("plant_snapshots")
            .select("*")
            .eq("system_id", systemId)
            .order("taken_at", { ascending: false })
            .limit(maxSnaps)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (readingsRes.error) throw new Error(`Could not load readings: ${readingsRes.error.message}`);
    if (snapsRes.error) throw new Error(`Could not load snapshots: ${snapsRes.error.message}`);

    const readings = (readingsRes.data as AnalysisRow[])
      .map((r) => ({ t: new Date(r.taken_at).getTime(), ...fromDb(r) }))
      .reverse();

    type SnapRow = AnalysisRow & { id: string; image_path: string; overlay_path: string };
    const snapRows = (snapsRes.data ?? []) as SnapRow[];
    const paths = snapRows.flatMap((s) => [s.image_path, s.overlay_path]);
    const signed = new Map<string, string>();
    if (paths.length) {
      const { data } = await sb.storage.from(SNAPSHOT_BUCKET).createSignedUrls(paths, SIGNED_URL_SECONDS);
      data?.forEach((d) => d.path && d.signedUrl && signed.set(d.path, d.signedUrl));
    }
    const snapshots = snapRows.map((s) => ({
      id: s.id,
      t: new Date(s.taken_at).getTime(),
      image: signed.get(s.image_path) ?? "",
      overlay: signed.get(s.overlay_path) ?? "",
      analysis: fromDb(s),
    }));
    return { readings, snapshots };
  }

  try {
    const data: PlantFile = JSON.parse(await fs.readFile(fileFor(systemId), "utf8"));
    return { readings: data.readings.slice(-maxReadings), snapshots: data.snapshots.slice(0, maxSnaps) };
  } catch {
    return { readings: [], snapshots: [] };
  }
}

function dataUrlToBuffer(dataUrl: string) {
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
}

export async function addPlantSnapshot(
  systemId: string,
  snap: { image: string; overlay: string; analysis: PlantAnalysis },
) {
  if (!SYSTEM_ID_RE.test(systemId)) throw new Error("Invalid system ID");
  const sb = db();

  if (sb) {
    const id = randomUUID();
    const day = new Date().toISOString().slice(0, 10);
    const imagePath = `${systemId}/${day}/${id}.jpg`;
    const overlayPath = `${systemId}/${day}/${id}-overlay.jpg`;
    const bucket = sb.storage.from(SNAPSHOT_BUCKET);
    const [a, b] = await Promise.all([
      bucket.upload(imagePath, dataUrlToBuffer(snap.image), { contentType: "image/jpeg" }),
      bucket.upload(overlayPath, dataUrlToBuffer(snap.overlay), { contentType: "image/jpeg" }),
    ]);
    if (a.error || b.error) throw new Error(`Could not upload snapshot: ${(a.error ?? b.error)?.message}`);

    const row = toDb(snap.analysis);
    const [r1, r2] = await Promise.all([
      sb.from("plant_readings").insert({ system_id: systemId, ...row }),
      sb.from("plant_snapshots").insert({ id, system_id: systemId, image_path: imagePath, overlay_path: overlayPath, ...row }),
    ]);
    if (r1.error || r2.error) throw new Error(`Could not save snapshot: ${(r1.error ?? r2.error)?.message}`);
    return { id, t: Date.now(), image: "", overlay: "", analysis: snap.analysis };
  }

  const data = await readPlantData(systemId, { readings: MAX_READINGS, snapshots: MAX_SNAPSHOTS });
  const t = Date.now();
  data.readings.push({ t, ...snap.analysis });
  data.snapshots.unshift({ id: randomUUID(), t, ...snap });
  data.readings = data.readings.slice(-MAX_READINGS);
  data.snapshots = data.snapshots.slice(0, MAX_SNAPSHOTS);
  await fs.mkdir(DIR, { recursive: true });
  await fs.writeFile(fileFor(systemId), JSON.stringify(data));
  return data.snapshots[0];
}

// ---------------------------------------------------------------------------
// Reports: all readings in a time range, aggregated per day / hour
// ---------------------------------------------------------------------------
export type ReportBucket = {
  start: number; // bucket start (ms)
  count: number;
  avgHealth: number;
  minHealth: number;
  maxHealth: number;
  avgDryness: number;
  avgGreen: number;
  avgYellow: number;
  avgBrown: number;
};

export type PlantReport = {
  from: number;
  to: number;
  total: number;
  summary: Omit<ReportBucket, "start"> | null;
  levels: Record<PlantAnalysis["level"], number>;
  daily: ReportBucket[];
  hourly: ReportBucket[];
  worst: { t: number; health: number; dryness: number } | null;
  best: { t: number; health: number; dryness: number } | null;
};

async function readingsBetween(systemId: string, from: number, to: number): Promise<PlantReading[]> {
  if (!SYSTEM_ID_RE.test(systemId)) return [];
  const sb = db();
  if (sb) {
    const out: PlantReading[] = [];
    const PAGE = 1000;
    for (let offset = 0; offset < 50000; offset += PAGE) {
      const { data, error } = await sb
        .from("plant_readings")
        .select("*")
        .eq("system_id", systemId)
        .gte("taken_at", new Date(from).toISOString())
        .lte("taken_at", new Date(to).toISOString())
        .order("taken_at", { ascending: true })
        .range(offset, offset + PAGE - 1);
      if (error) throw new Error(`Could not load readings: ${error.message}`);
      const rows = (data ?? []) as AnalysisRow[];
      out.push(...rows.map((r) => ({ t: new Date(r.taken_at).getTime(), ...fromDb(r) })));
      if (rows.length < PAGE) break;
    }
    return out;
  }
  const { readings } = await readPlantData(systemId, { readings: MAX_READINGS, snapshots: 0 });
  return readings.filter((r) => r.t >= from && r.t <= to);
}

function bucketize(list: PlantReading[], keyOf: (t: number) => number): ReportBucket[] {
  const map = new Map<number, PlantReading[]>();
  for (const r of list) {
    const k = keyOf(r.t);
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(r);
  }
  return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([start, rs]) => ({ start, ...stats(rs)! }));
}

function stats(rs: PlantReading[]): Omit<ReportBucket, "start"> | null {
  if (!rs.length) return null;
  const avg = (f: (r: PlantReading) => number) => Math.round((rs.reduce((s, r) => s + f(r), 0) / rs.length) * 10) / 10;
  return {
    count: rs.length,
    avgHealth: avg((r) => r.health),
    minHealth: Math.min(...rs.map((r) => r.health)),
    maxHealth: Math.max(...rs.map((r) => r.health)),
    avgDryness: avg((r) => r.exactDryness),
    avgGreen: avg((r) => r.greenPct),
    avgYellow: avg((r) => r.yellowPct),
    avgBrown: avg((r) => r.brownPct),
  };
}

/** tzOffsetMin: the viewer's getTimezoneOffset(), so days/hours match their clock */
export async function buildPlantReport(systemId: string, days: number, tzOffsetMin = 0): Promise<PlantReport> {
  const to = Date.now();
  const from = to - days * 24 * 60 * 60 * 1000;
  const all = await readingsBetween(systemId, from, to);
  // ignore frames where no plant was visible
  const list = all.filter((r) => r.level !== "none");
  const shift = -tzOffsetMin * 60 * 1000;
  const dayKey = (t: number) => Math.floor((t + shift) / 86400000) * 86400000 - shift;
  const hourKey = (t: number) => Math.floor(t / 3600000) * 3600000;

  const levels = { healthy: 0, mild: 0, moderate: 0, severe: 0, none: 0 } as PlantReport["levels"];
  for (const r of all) levels[r.level] = (levels[r.level] ?? 0) + 1;

  const pick = (cmp: (a: PlantReading, b: PlantReading) => boolean) =>
    list.length
      ? list.reduce((best, r) => (cmp(r, best) ? r : best))
      : null;
  const w = pick((a, b) => a.health < b.health);
  const b = pick((a, c) => a.health > c.health);

  return {
    from,
    to,
    total: all.length,
    summary: stats(list),
    levels,
    daily: bucketize(list, dayKey),
    hourly: days <= 2 ? bucketize(list, hourKey) : [],
    worst: w ? { t: w.t, health: w.health, dryness: w.exactDryness } : null,
    best: b ? { t: b.t, health: b.health, dryness: b.exactDryness } : null,
  };
}
