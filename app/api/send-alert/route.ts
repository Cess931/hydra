import { NextResponse } from "next/server";
import { sendAlertEmail, type AlertEmail } from "../../lib/alert-email";
import { logEmail } from "../../lib/email-log";
import { findBySystemId } from "../../lib/farmers";

// Farmer's Alerts tab "Send": emails the alert to the email saved
// for this farmer's account (set by the admin in Farmer Accounts).
export async function POST(request: Request) {
  let body: Partial<AlertEmail> & { systemId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const farmer = body.systemId ? await findBySystemId(String(body.systemId)) : null;
  if (!farmer) {
    return NextResponse.json(
      { error: "This account isn't linked to a farmer. Sign in with your QR badge." },
      { status: 404 },
    );
  }

  const result = await sendAlertEmail({
    to: farmer.email,
    name: farmer.name,
    title: String(body.title ?? ""),
    desc: body.desc,
    type: body.type,
    time: body.time,
  });

  await logEmail({
    to: farmer.email,
    name: farmer.name,
    subject: `HydroSense Alert: ${String(body.title ?? "")}`,
    kind: "alert",
    status: "error" in result ? "failed" : "sent",
    error: "error" in result ? result.error : undefined,
    resendId: "id" in result ? result.id : undefined,
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ id: result.id, to: farmer.email });
}
