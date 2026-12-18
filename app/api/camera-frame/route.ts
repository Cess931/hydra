import { NextResponse } from "next/server";
import { findBySystemId } from "../../lib/farmers";
import { cameraAllowed, cameraKeyMatches } from "../../lib/camera-key";
import { SNAPSHOT_BUCKET, db } from "../../lib/supabase";

// Latest frame from each farmer's ESP32-CAM.
// POST (from the ESP32): ?systemId=HS-XXXXXX&key=... with a JPEG body
// GET  (from the dashboard): ?systemId=HS-XXXXXX returns the newest JPEG


const MAX_BYTES = 600_000;
const memory = new Map<string, { jpeg: Uint8Array; t: number }>(); // local dev without Supabase
const path = (systemId: string) => `live/${systemId}.jpg`;

export async function POST(request: Request) {
  const params = new URL(request.url).searchParams;
  const systemId = params.get("systemId") ?? "";
  const key = params.get("key") ?? "";
  if (!cameraAllowed(systemId)) return NextResponse.json({ error: "Camera not enabled for this system." }, { status: 403 });

  const farmer = await findBySystemId(systemId);
  if (!farmer || !cameraKeyMatches(farmer.token, key)) {
    return NextResponse.json({ error: "Wrong camera key." }, { status: 401 });
  }

  const jpeg = new Uint8Array(await request.arrayBuffer());
  if (jpeg.length < 100 || jpeg.length > MAX_BYTES || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) {
    return NextResponse.json({ error: "Send a JPEG image under 600 KB." }, { status: 400 });
  }

  const sb = db();
  if (!sb) {
    memory.set(systemId, { jpeg, t: Date.now() });
    return NextResponse.json({ ok: true });
  }
  const { error } = await sb.storage
    .from(SNAPSHOT_BUCKET)
    .upload(path(systemId), jpeg, { contentType: "image/jpeg", upsert: true, cacheControl: "0" });
  if (error) return NextResponse.json({ error: "Could not store frame." }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function GET(request: Request) {
  const systemId = new URL(request.url).searchParams.get("systemId") ?? "";
  if (!cameraAllowed(systemId)) return new Response("No camera", { status: 404 });

  let jpeg: Uint8Array | null = null;
  let t = 0;
  const sb = db();
  if (!sb) {
    const m = memory.get(systemId);
    if (m) ({ jpeg, t } = m);
  } else {
    const bucket = sb.storage.from(SNAPSHOT_BUCKET);
    const [file, info] = await Promise.all([
      bucket.download(path(systemId)),
      bucket.list("live", { search: `${systemId}.jpg`, limit: 1 }),
    ]);
    if (file.data) jpeg = new Uint8Array(await file.data.arrayBuffer());
    const updated = info.data?.[0]?.updated_at;
    if (updated) t = Date.parse(updated);
  }
  if (!jpeg) return new Response("No frame yet", { status: 404 });

  return new Response(Buffer.from(jpeg), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "no-store",
      "X-Frame-Time": String(t),
      "X-Frame-Age": String(t ? Math.max(0, Date.now() - t) : 0), // server clock: viewers' clocks may be wrong
    },
  });
}
