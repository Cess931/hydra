import { NextResponse } from "next/server";
import { isAdmin } from "../../../lib/admin-auth";
import { clearEmailLog, readEmailLog } from "../../../lib/email-log";

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in as admin." }, { status: 401 });
  try {
    return NextResponse.json({ log: await readEmailLog() });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Could not load log." }, { status: 500 });
  }
}

export async function DELETE() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in as admin." }, { status: 401 });
  await clearEmailLog();
  return NextResponse.json({ ok: true });
}
