// Farmer sign-in cookie, set after a valid QR badge (server only).
// The badge token is part of the signature, so a new QR badge or a deleted account ends old sessions.
import { cookies } from "next/headers";
import { safeEqual, sessionSecret, sign } from "./admin-auth";
import { findBySystemId, type Farmer } from "./farmers";

const COOKIE = "hydra-farmer";
const MAX_AGE_S = 30 * 24 * 3600;

const signature = (farmer: Farmer, expires: string, secret: string) => sign(`farmer:${farmer.systemId}:${expires}:${farmer.token}`, secret);

export async function startFarmerSession(farmer: Farmer) {
  const secret = sessionSecret();
  if (!secret) return;
  const expires = String(Date.now() + MAX_AGE_S * 1000);
  (await cookies()).set(COOKIE, `${farmer.systemId}.${expires}.${signature(farmer, expires, secret)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE_S,
  });
}

export async function endFarmerSession() {
  (await cookies()).delete(COOKIE);
}

/** The signed-in farmer, or null */
export async function currentFarmer(): Promise<Farmer | null> {
  const secret = sessionSecret();
  const [systemId, expires, given] = ((await cookies()).get(COOKIE)?.value ?? "").split(".");
  if (!secret || !systemId || !expires || !given || !(Number(expires) > Date.now())) return null;
  const farmer = await findBySystemId(systemId);
  return farmer && safeEqual(given, signature(farmer, expires, secret)) ? farmer : null;
}
