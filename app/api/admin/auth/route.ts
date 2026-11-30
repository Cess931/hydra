import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE,
  adminPasswordConfigured,
  checkCredentials,
  createToken,
  isAdmin,
} from "../../../lib/admin-auth";

// Is the admin signed in?
export async function GET() {
  return NextResponse.json({
    authed: await isAdmin(),
    configured: adminPasswordConfigured(),
  });
}

// Sign in with the admin password
export async function POST(request: Request) {
  if (!adminPasswordConfigured()) {
    return NextResponse.json(
      { error: "ADMIN_PASSWORD is not set in .env.local." },
      { status: 500 },
    );
  }
  const { username, password } = await request
    .json()
    .catch(() => ({ username: "", password: "" }));
  if (!checkCredentials(String(username ?? ""), String(password ?? ""))) {
    return NextResponse.json({ error: "Incorrect username or password." }, { status: 401 });
  }
  const res = NextResponse.json({ authed: true });
  res.cookies.set(ADMIN_COOKIE, createToken(), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 12 * 60 * 60,
  });
  return res;
}

// Sign out
export async function DELETE() {
  const res = NextResponse.json({ authed: false });
  res.cookies.delete(ADMIN_COOKIE);
  return res;
}
