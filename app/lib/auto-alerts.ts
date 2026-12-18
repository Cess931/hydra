// Automatic alerts (server only), by email AND SMS. Farmers never send alerts themselves:
//  1. Plant risk      - a Snapshot AI result shows drying leaves (mild or worse).
//  2. Sensors offline - the ESP32 has sent no reading for OFFLINE_AFTER_MS.
// Every attempt (one row per channel) is written to the email log, which is also how repeats are avoided.
import { sendAlertEmail, sendPlantReport } from "./alert-email";
import { logEmail, readEmailLog, type EmailLogEntry } from "./email-log";
import { listFarmers, type Farmer } from "./farmers";
import { cameraAllowed } from "./camera-key";
import { LEVELS, type LeafLevel } from "./leaf-analysis";
import type { PlantAnalysis } from "./plant-data";
import { latestReading } from "./sensor-history";
import { sendSms, smsConfigured, toPhE164 } from "./sms";

export const OFFLINE_AFTER_MS = 2 * 60_000; // ESP32 uploads every second, so 2 min of silence = offline
const PLANT_REPEAT_MS = 6 * 3600_000; // same leaf level: at most one alert every 6 hours
const OFFLINE_REPEAT_MS = 12 * 3600_000; // still offline: reminder every 12 hours
const RETRY_FAILED_MS = 3600_000; // a failed alert is tried again after 1 hour, not on every check
const SAME_ATTEMPT_MS = 60_000; // email + SMS rows logged within a minute belong to one alert

const OFFLINE_TITLE = "Sensors offline";
const OFFLINE_SUBJECT = `HydroSense Alert: ${OFFLINE_TITLE}`;
const RANK: Record<LeafLevel, number> = { none: -1, healthy: 0, mild: 1, moderate: 2, severe: 3 };
const RISK_LEVELS: LeafLevel[] = ["mild", "moderate", "severe"];

type Kind = EmailLogEntry["kind"];
type SendResult = { id: string } | { error: string; status?: number };

const manilaTime = (t: number) =>
  new Date(t).toLocaleString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

// The farmer's last alert of one type, on either channel. If email failed but the SMS of the
// same alert went through (or the other way round), it counts as sent: the farmer was told.
function lastAlert(log: EmailLogEntry[], farmer: Farmer, match: (e: EmailLogEntry) => boolean) {
  const phone = toPhE164(farmer.phone ?? "");
  const rows = log.filter((e) => (e.to === farmer.email || (phone && e.to === phone)) && match(e));
  const newest = rows[0]; // log is newest first
  if (!newest) return undefined;
  return rows.find((e) => e.status === "sent" && newest.sentAt - e.sentAt < SAME_ATTEMPT_MS) ?? newest;
}

// Already handled? Sent = yes; failed = only for RETRY_FAILED_MS
function handled(e: EmailLogEntry | undefined, since: number) {
  if (!e || e.sentAt < since) return false;
  return e.status === "sent" || Date.now() - e.sentAt < RETRY_FAILED_MS;
}

const levelInSubject = (subject: string): LeafLevel | null =>
  RISK_LEVELS.find((l) => subject.includes(`(${LEVELS[l].label})`)) ?? null;

// Send one alert by email and SMS (when the farmer has a phone number), and log each channel
async function notify(farmer: Farmer, kind: Kind, subject: string, email: () => Promise<SendResult>, smsText: string) {
  const log = (to: string, r: SendResult) =>
    logEmail({
      to,
      name: farmer.name,
      subject,
      kind,
      status: "error" in r ? "failed" : "sent",
      error: "error" in r ? r.error : undefined,
      resendId: "id" in r ? r.id : undefined,
    });

  const phone = toPhE164(farmer.phone ?? "");
  const [mail, sms] = await Promise.all([
    email(),
    phone && smsConfigured() ? sendSms(phone, smsText) : Promise.resolve(null),
  ]);
  await log(farmer.email, mail);
  if (phone && sms) await log(phone, sms);

  const part = (name: string, r: SendResult | null) => (r ? `${name} ${"error" in r ? `failed (${r.error})` : "sent"}` : `${name} skipped`);
  return `${part("email", mail)}, ${part("sms", sms)}`;
}

// ---------------------------------------------------------------------------
// 1. Plant risk: called after each saved Snapshot AI result
// ---------------------------------------------------------------------------
export async function checkPlantRisk(farmer: Farmer, analysis: PlantAnalysis, overlay?: string) {
  if (!RISK_LEVELS.includes(analysis.level)) return;

  const last = lastAlert(await readEmailLog(), farmer, (e) => e.kind === "plant-auto");
  // Sending broken? Don't retry on every snapshot (every 10 s), only once an hour
  if (last?.status === "failed" && Date.now() - last.sentAt < RETRY_FAILED_MS) return;
  // Same or better level than the last alert: wait PLANT_REPEAT_MS. Worse: alert now.
  const lastLevel = last ? levelInSubject(last.subject) : null;
  const worse = !lastLevel || RANK[analysis.level] > RANK[lastLevel];
  if (!worse && last && Date.now() - last.sentAt < PLANT_REPEAT_MS) return;

  const r = await latestReading(farmer.systemId);
  const fresh = r && Date.now() - new Date(r.created_at).getTime() < OFFLINE_AFTER_MS;
  const info = LEVELS[analysis.level];

  await notify(
    farmer,
    "plant-auto",
    `HydroSense Alert: leaves ${analysis.dryness}% dry (${info.label})`,
    () =>
      sendPlantReport({
        to: farmer.email,
        name: farmer.name,
        systemId: farmer.systemId,
        reason: "auto",
        leaf: {
          dryness: analysis.dryness,
          exactDryness: analysis.exactDryness,
          levelLabel: info.label,
          advice: info.advice,
          greenPct: analysis.greenPct,
          yellowPct: analysis.yellowPct,
          brownPct: analysis.brownPct,
          image: overlay,
        },
        sensors: fresh
          ? { pH: r.ph, temp: r.temp, ec: r.ec ?? null, waterDistance: r.water_distance ?? null }
          : { pH: null, temp: null, ec: null, waterDistance: null },
      }),
    `HydroSense: ${info.label} - leaves ${analysis.dryness}% dry (${manilaTime(Date.now())}). ${info.advice}`,
  );
}

// ---------------------------------------------------------------------------
// 2. Sensors offline: one alert per outage, then a reminder every 12 hours
// ---------------------------------------------------------------------------
export async function checkSensorsOffline(farmer: Farmer, log?: EmailLogEntry[]) {
  if (!cameraAllowed(farmer.systemId)) return "no sensors";

  const r = await latestReading(farmer.systemId);
  const lastSeen = r ? new Date(r.created_at).getTime() : 0;
  if (Date.now() - lastSeen < OFFLINE_AFTER_MS) return "online";

  log ??= await readEmailLog();
  const last = lastAlert(log, farmer, (e) => e.kind === "alert" && e.subject === OFFLINE_SUBJECT);
  // Already alerted during this outage (after the last reading), and not yet time for a reminder
  if (last && last.sentAt > lastSeen && handled(last, Date.now() - OFFLINE_REPEAT_MS)) return "already alerted";

  const since = lastSeen ? manilaTime(lastSeen) : null;
  return notify(
    farmer,
    "alert",
    OFFLINE_SUBJECT,
    () =>
      sendAlertEmail({
        to: farmer.email,
        name: farmer.name,
        title: OFFLINE_TITLE,
        type: "warning",
        desc: since
          ? `Your HydroSense sensors stopped sending readings. Last reading: ${since}. Check the ESP32's power, wires and Wi-Fi.`
          : "Your HydroSense sensors have not sent any readings yet. Check the ESP32's power, wires and Wi-Fi.",
        time: `System ${farmer.systemId}`,
      }),
    since
      ? `HydroSense: Sensors offline since ${since}. Check the ESP32 power, wires and Wi-Fi.`
      : "HydroSense: Sensors have not sent any readings yet. Check the ESP32 power, wires and Wi-Fi.",
  );
}

// Every farmer with sensors: run by the schedule
export async function checkAllSystems() {
  const [farmers, log] = await Promise.all([listFarmers(), readEmailLog()]);
  const results: Record<string, string> = {};
  for (const f of farmers) {
    try {
      results[f.systemId] = await checkSensorsOffline(f, log);
    } catch (err) {
      results[f.systemId] = `error: ${err instanceof Error ? err.message : String(err)}`;
    }
  }
  return results;
}
