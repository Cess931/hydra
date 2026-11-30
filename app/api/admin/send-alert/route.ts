import { NextResponse } from "next/server";
import { isAdmin } from "../../../lib/admin-auth";
import { sendAlertEmail, type AlertEmail } from "../../../lib/alert-email";
import { logEmail } from "../../../lib/email-log";

export async function POST(request: Request) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Not signed in as admin." }, { status: 401 });
  }

  let body: Partial<AlertEmail>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const result = await sendAlertEmail({
    to: String(body.to ?? ""),
    name: body.name,
    title: String(body.title ?? ""),
    desc: body.desc,
    type: body.type,
  });

  await logEmail({
    to: String(body.to ?? ""),
    name: body.name,
    subject: `HydroSense Alert: ${String(body.title ?? "")}`,
    kind: "admin-alert",
    status: "error" in result ? "failed" : "sent",
    error: "error" in result ? result.error : undefined,
    resendId: "id" in result ? result.id : undefined,
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ id: result.id });
}
