// Farmer accounts — stored in Supabase (table "farmers") when configured,
// otherwise in data/farmers.json for local development.
import { randomBytes, randomUUID } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { SNAPSHOT_BUCKET, db } from "./supabase";
import { cameraAllowed, cameraKey } from "./camera-key";

export type Farmer = {
  id: string;
  name: string;
  email: string;
  phone: string;
  farm: string;
  systemId: string;
  createdAt: number;
  token: string; // secret inside the QR code
  cameraHost?: string; // ESP32-CAM https link
  cameraPort?: number;
};

export type PublicFarmer = Omit<Farmer, "token"> & { qr: string; cameraKey?: string };

export const QR_PREFIX = "HYDRA1:";

/** What the admin sees: includes the QR text */
export function toAdminView(f: Farmer): PublicFarmer {
  const { token, ...rest } = f;
  return {
    ...rest,
    qr: QR_PREFIX + token,
    ...(cameraAllowed(f.systemId) ? { cameraKey: cameraKey(token) } : {}),
  };
}

const newToken = () => randomBytes(24).toString("base64url");
const newSystemId = () => `HS-${randomBytes(3).toString("hex").toUpperCase()}`;

// ---------- Supabase row mapping ----------
type Row = {
  id: string;
  name: string;
  email: string;
  phone: string;
  farm: string;
  system_id: string;
  qr_token: string;
  camera_host: string | null;
  camera_port: number | null;
  created_at: string;
};

const fromRow = (r: Row): Farmer => ({
  id: r.id,
  name: r.name,
  email: r.email,
  phone: r.phone,
  farm: r.farm,
  systemId: r.system_id,
  token: r.qr_token,
  cameraHost: r.camera_host ?? undefined,
  cameraPort: r.camera_port ?? undefined,
  createdAt: new Date(r.created_at).getTime(),
});

function fail(message: string, error: { message: string } | null): never {
  throw new Error(error ? `${message}: ${error.message}` : message);
}

// ---------- Local JSON fallback ----------
const FILE = path.join(process.cwd(), "data", "farmers.json");

async function readAll(): Promise<Farmer[]> {
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8"));
  } catch {
    return [];
  }
}

async function writeAll(farmers: Farmer[]) {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  await fs.writeFile(FILE, JSON.stringify(farmers, null, 2));
}

/** Delete every snapshot picture stored for this farmer (folder <systemId>/<day>/...) */
async function removeSnapshotFiles(systemId: string) {
  const sb = db();
  if (!sb || !/^HS-[A-Z0-9-]{3,24}$/.test(systemId)) return;
  const bucket = sb.storage.from(SNAPSHOT_BUCKET);
  const { data: days } = await bucket.list(systemId, { limit: 1000 });
  for (const day of days ?? []) {
    const { data: files } = await bucket.list(`${systemId}/${day.name}`, { limit: 1000 });
    const paths = (files ?? []).map((f) => `${systemId}/${day.name}/${f.name}`);
    if (paths.length) await bucket.remove(paths);
  }
}

// ---------- API ----------
export async function listFarmers(): Promise<Farmer[]> {
  const sb = db();
  if (sb) {
    const { data, error } = await sb.from("farmers").select("*").order("created_at", { ascending: false });
    if (error) fail("Could not load farmers", error);
    return (data as Row[]).map(fromRow);
  }
  return (await readAll()).sort((a, b) => b.createdAt - a.createdAt);
}

export async function createFarmer(input: { name: string; email: string; phone?: string; farm?: string }) {
  const sb = db();
  if (sb) {
    const { data: existing } = await sb.from("farmers").select("id").ilike("email", input.email).limit(1);
    if (existing?.length) throw new Error("A farmer with this email already exists.");
    const { data, error } = await sb
      .from("farmers")
      .insert({
        name: input.name,
        email: input.email,
        phone: input.phone ?? "",
        farm: input.farm ?? "",
        system_id: newSystemId(),
        qr_token: newToken(),
      })
      .select()
      .single();
    if (error) fail(error.code === "23505" ? "A farmer with this email already exists" : "Could not create account", error);
    return fromRow(data as Row);
  }

  const farmers = await readAll();
  if (farmers.some((f) => f.email.toLowerCase() === input.email.toLowerCase())) {
    throw new Error("A farmer with this email already exists.");
  }
  const farmer: Farmer = {
    id: randomUUID(),
    name: input.name,
    email: input.email,
    phone: input.phone ?? "",
    farm: input.farm ?? "",
    systemId: newSystemId(),
    createdAt: Date.now(),
    token: newToken(),
  };
  farmers.push(farmer);
  await writeAll(farmers);
  return farmer;
}

export async function deleteFarmer(id: string) {
  const sb = db();
  if (sb) {
    const { data, error } = await sb.from("farmers").delete().eq("id", id).select("system_id");
    if (error) fail("Could not delete farmer", error);
    const systemId = (data as { system_id: string }[] | null)?.[0]?.system_id;
    if (systemId) await removeSnapshotFiles(systemId);
    return Boolean(systemId);
  }
  const farmers = await readAll();
  const next = farmers.filter((f) => f.id !== id);
  await writeAll(next);
  return next.length !== farmers.length;
}

async function updateFarmer(id: string, patch: Partial<Row>) {
  const sb = db();
  if (!sb) return null;
  const { data, error } = await sb.from("farmers").update(patch).eq("id", id).select().maybeSingle();
  if (error) fail("Could not update farmer", error);
  return data ? fromRow(data as Row) : null;
}

/** Change a farmer's details (the QR badge and System ID stay the same). null if not found. */
export async function editFarmer(id: string, input: { name: string; email: string; phone: string; farm: string }) {
  const sb = db();
  if (sb) {
    const { data: dup } = await sb.from("farmers").select("id").ilike("email", input.email).neq("id", id).limit(1);
    if (dup?.length) throw new Error("Another farmer already uses this email.");
    return updateFarmer(id, { name: input.name, email: input.email, phone: input.phone, farm: input.farm });
  }
  const farmers = await readAll();
  const farmer = farmers.find((f) => f.id === id);
  if (!farmer) return null;
  if (farmers.some((f) => f.id !== id && f.email.toLowerCase() === input.email.toLowerCase())) {
    throw new Error("Another farmer already uses this email.");
  }
  Object.assign(farmer, input);
  await writeAll(farmers);
  return farmer;
}

/** New QR code: the old one stops working */
export async function regenerateQr(id: string) {
  if (db()) return updateFarmer(id, { qr_token: newToken() });
  const farmers = await readAll();
  const farmer = farmers.find((f) => f.id === id);
  if (!farmer) return null;
  farmer.token = newToken();
  await writeAll(farmers);
  return farmer;
}

/** Assign (or clear) the farmer's ESP32-CAM link */
export async function setCamera(id: string, host: string, port: number) {
  if (db()) return updateFarmer(id, { camera_host: host || null, camera_port: host && port ? port : null });
  const farmers = await readAll();
  const farmer = farmers.find((f) => f.id === id);
  if (!farmer) return null;
  farmer.cameraHost = host || undefined;
  farmer.cameraPort = host && port ? port : undefined;
  await writeAll(farmers);
  return farmer;
}

export async function findBySystemId(systemId: string) {
  const sb = db();
  if (sb) {
    const { data } = await sb.from("farmers").select("*").eq("system_id", systemId).maybeSingle();
    return data ? fromRow(data as Row) : null;
  }
  return (await readAll()).find((f) => f.systemId === systemId) ?? null;
}

export async function findByQr(text: string) {
  const trimmed = text.trim();
  if (!trimmed.startsWith(QR_PREFIX)) return null;
  const token = trimmed.slice(QR_PREFIX.length);
  if (!token) return null;
  const sb = db();
  if (sb) {
    const { data } = await sb.from("farmers").select("*").eq("qr_token", token).maybeSingle();
    return data ? fromRow(data as Row) : null;
  }
  return (await readAll()).find((f) => f.token === token) ?? null;
}
