import { NextResponse } from "next/server";
import { confirmAdminPassword, isAdmin } from "../../../lib/admin-auth";

// Re-check the signed-in admin's password before opening a sensitive form (edit farmer).
// The change itself checks the password again on the server.
export async function POST(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in as admin." }, { status: 401 });
  const { password } = await request.json().catch(() => ({ password: "" }));
  if (!(await confirmAdminPassword(String(password ?? "")))) {
    return NextResponse.json({ error: "Incorrect admin password." }, { status: 403 });
  }
  return NextResponse.json({ ok: true });
}
