// One-time copy of local data/ files into Supabase.
// Run from the project folder:  node scripts/migrate-to-supabase.mjs
// Safe to re-run: farmers are matched by system ID; readings/snapshots/emails are only copied
// for farmers that don't have any yet in Supabase.
import { readFileSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

// Load .env.local
for (const line of readFileSync(".env.local", "utf8").split("\n")) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
  process.exit(1);
}
const sb = createClient(url, key, { auth: { persistSession: false } });
const readJson = (p, fallback) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : fallback);
const iso = (t) => new Date(t).toISOString();
const analysis = (a) => ({
  health: a.health ?? 0,
  dryness: a.dryness,
  exact_dryness: a.exactDryness,
  green_pct: a.greenPct,
  yellow_pct: a.yellowPct,
  brown_pct: a.brownPct,
  coverage: a.coverage,
  level: a.level,
});

// 1) Farmers (keep the same QR token so printed badges keep working)
const farmers = readJson("data/farmers.json", []);
for (const f of farmers) {
  const { error } = await sb.from("farmers").upsert(
    {
      id: f.id,
      name: f.name,
      email: f.email,
      phone: f.phone ?? "",
      farm: f.farm ?? "",
      system_id: f.systemId,
      qr_token: f.token,
      camera_host: f.cameraHost ?? null,
      camera_port: f.cameraPort ?? null,
      created_at: iso(f.createdAt),
    },
    { onConflict: "system_id" },
  );
  console.log(error ? `✗ farmer ${f.name}: ${error.message}` : `✓ farmer ${f.name} (${f.systemId})`);
}

// 2) Plant readings + snapshots
const plantDir = "data/plant";
if (existsSync(plantDir)) {
  for (const file of readdirSync(plantDir).filter((n) => n.endsWith(".json"))) {
    const systemId = path.basename(file, ".json");
    const { count } = await sb.from("plant_readings").select("id", { count: "exact", head: true }).eq("system_id", systemId);
    if (count) {
      console.log(`• ${systemId}: already has data in Supabase, skipped`);
      continue;
    }
    const data = readJson(path.join(plantDir, file), { readings: [], snapshots: [] });

    const rows = data.readings.map((r) => ({ system_id: systemId, taken_at: iso(r.t), ...analysis(r) }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await sb.from("plant_readings").insert(rows.slice(i, i + 500));
      if (error) console.log(`✗ readings ${systemId}: ${error.message}`);
    }

    let snaps = 0;
    for (const s of data.snapshots) {
      const id = randomUUID();
      const day = iso(s.t).slice(0, 10);
      const imagePath = `${systemId}/${day}/${id}.jpg`;
      const overlayPath = `${systemId}/${day}/${id}-overlay.jpg`;
      const buf = (d) => Buffer.from(d.slice(d.indexOf(",") + 1), "base64");
      const up1 = await sb.storage.from("plant-snapshots").upload(imagePath, buf(s.image), { contentType: "image/jpeg" });
      const up2 = await sb.storage.from("plant-snapshots").upload(overlayPath, buf(s.overlay), { contentType: "image/jpeg" });
      if (up1.error || up2.error) {
        console.log(`✗ snapshot upload ${systemId}: ${(up1.error ?? up2.error).message}`);
        continue;
      }
      const { error } = await sb.from("plant_snapshots").insert({
        id,
        system_id: systemId,
        taken_at: iso(s.t),
        image_path: imagePath,
        overlay_path: overlayPath,
        ...analysis(s.analysis),
      });
      if (!error) snaps++;
    }
    console.log(`✓ ${systemId}: ${rows.length} readings, ${snaps} snapshots`);
  }
}

// 3) Email log
const log = readJson("data/email-log.json", []);
if (log.length) {
  const { count } = await sb.from("email_log").select("id", { count: "exact", head: true });
  if (count) console.log("• email log: already has entries in Supabase, skipped");
  else {
    const { error } = await sb.from("email_log").insert(
      log.map((e) => ({
        sent_at: iso(e.sentAt),
        to_email: e.to,
        name: e.name ?? null,
        subject: e.subject,
        kind: e.kind,
        status: e.status,
        error: e.error ?? null,
        resend_id: e.resendId ?? null,
      })),
    );
    console.log(error ? `✗ email log: ${error.message}` : `✓ email log: ${log.length} entries`);
  }
}
console.log("Done.");
