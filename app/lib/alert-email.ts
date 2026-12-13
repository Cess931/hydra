// Shared HydroSense emails (server only)
// Sends through Gmail (free) when GMAIL_USER + GMAIL_APP_PASSWORD are set,
// otherwise through Resend (RESEND_API_KEY).
import nodemailer, { type Transporter } from "nodemailer";
import { waterGrade } from "./water-grade";

type Outgoing = {
  to: string;
  subject: string;
  html: string;
  attachments?: { filename: string; content: string }[]; // base64
};

let gmailTransport: Transporter | null = null;

export function emailProvider(): "gmail" | "resend" | null {
  if (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) return "gmail";
  if (process.env.RESEND_API_KEY) return "resend";
  return null;
}

async function deliver(msg: Outgoing): Promise<{ id: string } | { error: string; status: number }> {
  const provider = emailProvider();
  if (!provider) {
    return {
      error: "Email is not set up yet: add GMAIL_USER and GMAIL_APP_PASSWORD to .env.local.",
      status: 500,
    };
  }

  if (provider === "gmail") {
    const user = process.env.GMAIL_USER as string;
    gmailTransport ??= nodemailer.createTransport({
      service: "gmail",
      auth: { user, pass: (process.env.GMAIL_APP_PASSWORD as string).replace(/\s+/g, "") },
    });
    try {
      const info = await gmailTransport.sendMail({
        from: { name: process.env.EMAIL_FROM_NAME || "HydroSense", address: user },
        to: msg.to,
        subject: msg.subject,
        html: msg.html,
        attachments: msg.attachments?.map((a) => ({
          filename: a.filename,
          content: Buffer.from(a.content, "base64"),
        })),
      });
      return { id: info.messageId };
    } catch (err) {
      gmailTransport = null;
      const text = err instanceof Error ? err.message : String(err);
      return {
        error: /Invalid login|Username and Password not accepted|535/i.test(text)
          ? "Gmail rejected the login. Check GMAIL_USER and use a 16-letter Gmail App Password (not your normal password)."
          : `Gmail could not send the email: ${text}`,
        status: 502,
      };
    }
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.RESEND_FROM || "HydroSense <onboarding@resend.dev>",
      to: [msg.to],
      subject: msg.subject,
      html: msg.html,
      ...(msg.attachments?.length ? { attachments: msg.attachments } : {}),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { error: data?.message || "Resend could not send the email.", status: res.status };
  return { id: data.id };
}

export type AlertEmail = {
  to: string;
  name?: string;
  title: string;
  desc?: string;
  type?: string;
  time?: string;
};

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Sends the alert through Resend. Returns { id } or { error, status }. */
export async function sendAlertEmail(
  alert: AlertEmail,
): Promise<{ id: string } | { error: string; status: number }> {
  const to = alert.to.trim();
  const title = alert.title.trim();
  if (!EMAIL_RE.test(to) || !title) {
    return { error: "A valid client email and alert title are required.", status: 400 };
  }

  const name = escapeHtml((alert.name ?? "").trim() || "there");
  const safeTitle = escapeHtml(title);
  const desc = escapeHtml((alert.desc ?? "").trim());
  const time = escapeHtml((alert.time ?? "").trim());
  const isWarning = alert.type === "warning";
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

  return deliver({ to, subject: `HydroSense Alert: ${title}`, html });
}

// ---------------------------------------------------------------------------
// Plant data report (leaf dryness + sensor readings)
// ---------------------------------------------------------------------------
export type PlantReport = {
  to: string;
  name?: string;
  reason?: "auto" | "manual";
  leaf?: {
    dryness: number;
    exactDryness: number;
    levelLabel: string;
    advice: string;
    greenPct: number;
    yellowPct: number;
    brownPct: number;
    image?: string; // jpeg data URL of the highlighted analysis
  };
  sensors?: { pH?: number | null; temp?: number | null; ec?: number | null; waterDistance?: number | null }; // null = no reading
  systemId?: string;
};

export async function sendPlantReport(
  report: PlantReport,
): Promise<{ id: string } | { error: string; status: number }> {
  const to = report.to.trim();
  if (!EMAIL_RE.test(to)) return { error: "No valid email for this farmer.", status: 400 };

  const name = escapeHtml((report.name ?? "").trim() || "there");
  const leaf = report.leaf;
  const s = report.sensors ?? {};
  const num = (v: unknown, d = 1) => (typeof v === "number" && isFinite(v) ? v.toFixed(d) : "—");
  const dry = leaf ? Math.max(0, Math.min(100, Number(leaf.dryness) || 0)) : 0;
  const color = !leaf ? "#10DDA0" : dry < 10 ? "#10DDA0" : dry < 25 ? "#fde047" : dry < 50 ? "#fb923c" : "#f87171";

  const leafBlock = leaf
    ? `
      <div style="border-left:4px solid ${color};padding:14px 16px;background:#00212b;border-radius:8px;margin-bottom:16px;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;color:${color};font-weight:bold;">Leaf dryness</div>
        <div style="font-size:34px;font-weight:bold;color:#ffffff;margin-top:4px;">${dry}%</div>
        <div style="font-size:15px;font-weight:bold;color:${color};">${escapeHtml(leaf.levelLabel)}</div>
        <div style="font-size:13px;color:#b6dce2;margin-top:8px;line-height:1.5;">${escapeHtml(leaf.advice)}</div>
        <table style="width:100%;margin-top:12px;font-size:12px;color:#b6dce2;border-collapse:collapse;">
          <tr>
            <td>🟢 Healthy green: <b style="color:#fff">${num(leaf.greenPct)}%</b></td>
            <td>🟡 Drying: <b style="color:#fff">${num(leaf.yellowPct)}%</b></td>
            <td>🟤 Dried: <b style="color:#fff">${num(leaf.brownPct)}%</b></td>
          </tr>
        </table>
      </div>`
    : "";

  const sensorRow = (label: string, value: string) =>
    `<td style="padding:10px;background:#00212b;border-radius:8px;text-align:center;">
       <div style="font-size:11px;color:#6fa3ad;">${label}</div>
       <div style="font-size:18px;font-weight:bold;color:#ffffff;margin-top:2px;">${value}</div>
     </td>`;

  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;background:#00171f;padding:32px 16px;">
    <div style="max-width:560px;margin:0 auto;background:#002a36;border:1px solid #0e4a57;border-radius:16px;padding:28px;color:#e2f3f5;">
      <div style="font-size:20px;font-weight:bold;color:#ffffff;margin-bottom:4px;">Hydro<span style="color:#20e5dc;">Sense</span></div>
      <div style="font-size:12px;color:#6fa3ad;margin-bottom:20px;">Plant report${report.systemId ? ` · ${escapeHtml(report.systemId)}` : ""} · ${new Date().toLocaleString("en-PH")}</div>
      <p style="margin:0 0 16px;font-size:14px;">Hi ${name}, here is the latest data from your hydroponic system.</p>
      ${leafBlock}
      <table style="width:100%;border-collapse:separate;border-spacing:6px;margin:0 -6px 16px;">
        <tr>
          ${sensorRow("pH", num(s.pH, 2))}
          ${sensorRow("Temp", s.temp == null ? "—" : `${num(s.temp)} °C`)}
          ${sensorRow("EC", s.ec == null ? "—" : `${num(s.ec, 2)} mS/cm`)}
          ${sensorRow("Water", typeof s.waterDistance !== "number" ? "—" : `${waterGrade(s.waterDistance).label} (${num(s.waterDistance, 0)} cm)`)}
        </tr>
      </table>
      ${leaf?.image ? `<p style="margin:0 0 16px;font-size:12px;color:#6fa3ad;">The highlighted leaf photo is attached (amber = drying, red = dried).</p>` : ""}
      <p style="margin:0;font-size:12px;color:#6fa3ad;">Sent by your HydroSense hydroponics monitoring system.</p>
    </div>
  </div>`;

  const attachments: { filename: string; content: string }[] = [];
  const m = leaf?.image?.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
  if (m && m[1].length < 4_000_000) attachments.push({ filename: "leaf-analysis.jpg", content: m[1] });

  const subject = leaf
    ? `HydroSense: leaves ${dry}% dry (${leaf.levelLabel})`
    : "HydroSense: plant report";

  return deliver({ to, subject, html, attachments });
}
