import { NextResponse } from "next/server";
import { isAdmin } from "../../../lib/admin-auth";
import { sendAlertEmail } from "../../../lib/alert-email";
import { logEmail } from "../../../lib/email-log";
import { findBySystemId } from "../../../lib/farmers";
import { sendSms, toPhE164 } from "../../../lib/sms";

// Manual alerts: ADMIN ONLY (farmers get automatic alerts, see app/lib/auto-alerts.ts).
// Body, either:
//   { systemId, title, desc?, type?, email?: boolean, sms?: boolean } - a farmer's saved email and/or phone (Farm View)
//   { to, name?, title, desc?, type? }                               - any email address (Email Log)
export async function POST(request: Request) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Not signed in as admin." }, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid request." }, { status: 400 });

  const title = String(body.title ?? "").trim();
  const desc = String(body.desc ?? "").trim();
  const type = body.type === "warning" ? "warning" : "info";
  if (!title) return NextResponse.json({ error: "Write a title for the message." }, { status: 400 });
  const subject = `HydroSense Alert: ${title}`;

  // A farmer, by system ID: email and/or SMS
  if (body.systemId) {
    const farmer = await findBySystemId(String(body.systemId));
    if (!farmer) return NextResponse.json({ error: "Farmer not found." }, { status: 404 });
    const wantEmail = body.email !== false;
    const wantSms = body.sms === true;
    if (!wantEmail && !wantSms) return NextResponse.json({ error: "Choose email, SMS or both." }, { status: 400 });

    type Outcome = { ok: boolean; error?: string; pending?: string };
    const results: { email?: Outcome; sms?: Outcome } = {};

    if (wantEmail) {
      const r = await sendAlertEmail({ to: farmer.email, name: farmer.name, title, desc, type, time: "Sent by your HydroSense admin" });
      await logEmail({
        to: farmer.email, name: farmer.name, subject, kind: "admin-alert",
        status: "error" in r ? "failed" : "sent",
        error: "error" in r ? r.error : undefined,
        resendId: "id" in r ? r.id : undefined,
      });
      results.email = "error" in r ? { ok: false, error: r.error } : { ok: true };
    }

    if (wantSms) {
      const phone = toPhE164(farmer.phone ?? "");
      const r = phone
        ? await sendSms(phone, `HydroSense: ${title}${desc ? ` - ${desc}` : ""}`, { waitMs: 10_000 })
        : { error: "This farmer has no valid mobile number saved." };
      await logEmail({
        to: phone ?? (farmer.phone || "no phone"), name: farmer.name, subject, kind: "admin-alert",
        status: "error" in r ? "failed" : "sent",
        error: "error" in r ? r.error : "pending" in r ? r.pending : undefined,
        resendId: "id" in r ? r.id : undefined,
      });
      results.sms = "error" in r ? { ok: false, error: r.error } : { ok: true, pending: r.pending };
    }

    const anyOk = results.email?.ok || results.sms?.ok;
    return NextResponse.json({ results, email: farmer.email, phone: farmer.phone }, { status: anyOk ? 200 : 502 });
  }

  // Any email address (Email Log "Send alert")
  const to = String(body.to ?? "");
  const result = await sendAlertEmail({ to, name: body.name, title, desc, type });
  await logEmail({
    to, name: body.name, subject, kind: "admin-alert",
    status: "error" in result ? "failed" : "sent",
    error: "error" in result ? result.error : undefined,
    resendId: "id" in result ? result.id : undefined,
  });
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ id: result.id });
}
