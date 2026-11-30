// Admin session helpers (server only)
import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE = "hydra-admin";

function sign(value: string, secret: string) {
  return createHmac("sha256", secret).update(value).digest("hex");
}

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export function adminPasswordConfigured() {
  return Boolean(process.env.ADMIN_PASSWORD);
}

export function checkCredentials(username: string, password: string) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  const expectedUser = process.env.ADMIN_USERNAME || "admin";
  const userOk = safeEqual(sign(username, "user"), sign(expectedUser, "user"));
  const passOk = safeEqual(sign(password, "pw"), sign(expected, "pw"));
  return userOk && passOk;
}

/** Token valid for 12 hours: "<expiry>.<signature>" */
export function createToken() {
  const secret = process.env.ADMIN_PASSWORD as string;
  const expires = String(Date.now() + 12 * 60 * 60 * 1000);
  return `${expires}.${sign(expires, secret)}`;
}

export async function isAdmin() {
  const secret = process.env.ADMIN_PASSWORD;
  if (!secret) return false;
  const token = (await cookies()).get(ADMIN_COOKIE)?.value ?? "";
  const [expires, signature] = token.split(".");
  if (!expires || !signature || Number(expires) < Date.now()) return false;
  return safeEqual(signature, sign(expires, secret));
}
