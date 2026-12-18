// Admin accounts + sessions (server only).
// Accounts live in the Supabase table "admins" (password stored as a scrypt hash).
// Fallback when Supabase isn't configured: ADMIN_USERNAME / ADMIN_PASSWORD in .env.local.
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { db } from "./supabase";

export const ADMIN_COOKIE = "hydra-admin";

export function sign(value: string, secret: string) {
  return createHmac("sha256", secret).update(value).digest("hex");
}

export function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Secret used to sign session cookies */
export function sessionSecret(): string | null {
  if (process.env.ADMIN_SESSION_SECRET) return process.env.ADMIN_SESSION_SECRET;
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return createHash("sha256").update("hydra-admin-session:" + process.env.SUPABASE_SERVICE_ROLE_KEY).digest("hex");
  }
  return process.env.ADMIN_PASSWORD || null;
}

/** Can admins sign in at all on this server? */
export function adminPasswordConfigured() {
  return Boolean(db() || process.env.ADMIN_PASSWORD);
}

/** "scrypt$N$salt$hash" */
export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex");
  return `scrypt$16384$${salt}$${hash}`;
}

function verifyPassword(password: string, stored: string) {
  const [algo, n, salt, hash] = stored.split("$");
  if (algo !== "scrypt" || !salt || !hash) return false;
  const test = scryptSync(password, salt, 64, { N: Number(n) || 16384, r: 8, p: 1 }).toString("hex");
  return safeEqual(test, hash);
}

export async function checkCredentials(username: string, password: string): Promise<boolean> {
  const sb = db();
  if (sb) {
    const { data, error } = await sb
      .from("admins")
      .select("password_hash")
      .eq("username", username.trim().toLowerCase())
      .maybeSingle();
    if (!error && data?.password_hash) return verifyPassword(password, data.password_hash);
    // table missing / no such admin: fall through to .env admin (if any)
  }
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  const expectedUser = process.env.ADMIN_USERNAME || "admin";
  const userOk = safeEqual(sign(username, "user"), sign(expectedUser, "user"));
  const passOk = safeEqual(sign(password, "pw"), sign(expected, "pw"));
  return userOk && passOk;
}

/** Token valid for 12 hours: "<expiry>.<username, base64url>.<signature>" */
export function createToken(username: string) {
  const secret = sessionSecret();
  if (!secret) throw new Error("No admin session secret configured");
  const expires = String(Date.now() + 12 * 60 * 60 * 1000);
  const user = Buffer.from(username.trim().toLowerCase()).toString("base64url");
  return `${expires}.${user}.${sign(`${expires}.${user}`, secret)}`;
}

/** The signed-in admin's session, or null. username is "" for tokens made before it was stored. */
async function readSession(): Promise<{ username: string } | null> {
  const secret = sessionSecret();
  if (!secret) return null;
  const parts = ((await cookies()).get(ADMIN_COOKIE)?.value ?? "").split(".");
  const expires = parts[0];
  if (!expires || Number(expires) < Date.now()) return null;
  if (parts.length === 2) return parts[1] && safeEqual(parts[1], sign(expires, secret)) ? { username: "" } : null;
  if (parts.length === 3 && parts[2] && safeEqual(parts[2], sign(`${expires}.${parts[1]}`, secret))) {
    return { username: Buffer.from(parts[1], "base64url").toString() };
  }
  return null;
}

export async function isAdmin() {
  return (await readSession()) !== null;
}

/**
 * Re-check the signed-in admin's password before a sensitive change (editing a farmer).
 * Checked against the admin who signed in; for older sessions with no stored username,
 * any admin account's password is accepted.
 */
export async function confirmAdminPassword(password: string): Promise<boolean> {
  const session = await readSession();
  if (!session || !password) return false;
  if (session.username) return checkCredentials(session.username, password);

  const sb = db();
  if (sb) {
    const { data, error } = await sb.from("admins").select("password_hash");
    if (!error && data?.some((a) => a.password_hash && verifyPassword(password, a.password_hash))) return true;
  }
  const expected = process.env.ADMIN_PASSWORD;
  return Boolean(expected) && safeEqual(sign(password, "pw"), sign(expected as string, "pw"));
}
