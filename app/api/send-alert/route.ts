import { NextResponse } from "next/server";

type AlertPayload = {
  to?: string;
  name?: string;
  title?: string;
  desc?: string;
  type?: string;
  time?: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function POST(request: Request) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Email is not set up yet: RESEND_API_KEY is missing in .env.local." },
      { status: 500 },
    );
  }

  let body: AlertPayload;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const to = (body.to ?? "").trim();
  const title = (body.title ?? "").trim();
  if (!EMAIL_RE.test(to) || !title) {
    return NextResponse.json(
      { error: "A valid client email and alert title are required." },
      { status: 400 },
    );
  }

  const name = escapeHtml((body.name ?? "there").trim() || "there");
  const safeTitle = escapeHtml(title);
  const desc = escapeHtml((body.desc ?? "").trim());
  const time = escapeHtml((body.time ?? "").trim());
  const isWarning = body.type === "warning";
  const accent = isWarning ? "#f59e0b" : "#10DDA0";
  const label = isWarning ? "Action needed" : "Update";

  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;background:#00171f;padding:32px 16px;">
    <div style="max-width:520px;margin:0 auto;background:#002a36;border:1px solid #0e4a57;border-radius:16px;padding:28px;color:#e2f3f5;">
      <div style="font-size:20px;font-weight:bold;color:#ffffff;margin-bottom:20px;">
        Hydro<span style="color:#20e5dc;">Sense</span>
      </div>
      <p style="margin:0 0 16px;font-size:14px;">Hi ${name},</p>
      <div style="border-left:4px solid ${accent};padding:12px 16px;background:#00212b;border-radius:8px;margin-bottom:16px;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;color:${accent};font-weight:bold;">${label}</div>
        <div style="font-size:16px;font-weight:bold;color:#ffffff;margin-top:4px;">${safeTitle}</div>
        ${desc ? `<div style="font-size:14px;color:#b6dce2;margin-top:6px;line-height:1.5;">${desc}</div>` : ""}
        ${time ? `<div style="font-size:12px;color:#6fa3ad;margin-top:8px;">${time}</div>` : ""}
      </div>
      <p style="margin:0;font-size:12px;color:#6fa3ad;">Sent by your HydroSense hydroponics monitoring system.</p>
    </div>
  </div>`;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM || "HydroSense <onboarding@resend.dev>",
      to: [to],
      subject: `HydroSense Alert: ${title}`,
      html,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return NextResponse.json(
      { error: data?.message || "Resend could not send the email." },
      { status: res.status },
    );
  }

  return NextResponse.json({ id: data.id });
}
