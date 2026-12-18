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

// DELETE = clear the whole log; DELETE ?status=failed = only the failed entries
export async function DELETE(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in as admin." }, { status: 401 });
  const status = new URL(request.url).searchParams.get("status");
  await clearEmailLog(status === "failed" ? "failed" : undefined);
  return NextResponse.json({ ok: true });
}
