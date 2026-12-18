// SMS alerts (server only) through "SMS Gateway for Android" (sms-gate.app), cloud mode:
// HydroSense -> api.sms-gate.app -> the Android phone running the app -> normal SMS from its SIM.
// Free: the only cost is the SIM's load (an unli-text promo covers it).
// Settings: SMSGATE_USERNAME and SMSGATE_PASSWORD, shown in the app under Settings -> Cloud Server.

const API = "https://api.sms-gate.app/3rdparty/v1/messages";

export const smsConfigured = () => Boolean(process.env.SMSGATE_USERNAME && process.env.SMSGATE_PASSWORD);

/** Philippine mobile number in any common form (0917…, 917…, 63917…, +63 917…) -> +63917…, else null */
export function toPhE164(phone: string): string | null {
  const d = phone.replace(/\D/g, "");
  if (/^09\d{9}$/.test(d)) return `+63${d.slice(1)}`;
  if (/^9\d{9}$/.test(d)) return `+63${d}`;
  if (/^639\d{9}$/.test(d)) return `+${d}`;
  return null;
}

const DEVICES_API = "https://api.sms-gate.app/3rdparty/v1/devices";
const OFFLINE_AFTER_MS = 3 * 60_000; // the app checks in often while running; quiet this long means asleep or off

const authHeader = () =>
  `Basic ${Buffer.from(`${process.env.SMSGATE_USERNAME}:${process.env.SMSGATE_PASSWORD}`).toString("base64")}`;

const manilaTime = (d: Date) =>
  d.toLocaleString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Why a queued text may not go out: the gateway phone has not checked in lately. null when it looks online. */
async function gatewayOfflineNote(): Promise<string | null> {
  try {
    const res = await fetch(DEVICES_API, { headers: { Authorization: authHeader() }, signal: AbortSignal.timeout(8_000) });
    const devices = (await res.json().catch(() => [])) as { lastSeen?: string }[];
    if (!res.ok || !Array.isArray(devices)) return null;
    if (!devices.length) return "No phone is connected to the SMS gateway. Open the SMS Gateway app and start the service.";
    const last = Math.max(...devices.map((d) => (d.lastSeen ? Date.parse(d.lastSeen) : 0)));
    if (Date.now() - last < OFFLINE_AFTER_MS) return null;
    return (
      `Queued, not sent yet: the SMS gateway phone has been offline since ${last ? manilaTime(new Date(last)) : "it was set up"}. ` +
      `It sends when the phone is back online (open the SMS Gateway app; keep Autostart on and battery saver off).`
    );
  } catch {
    return null;
  }
}

/** Follow a queued message for a few seconds: did the phone send it? */
async function followUp(id: string, waitMs: number): Promise<{ sent: true } | { error: string } | null> {
  const until = Date.now() + waitMs;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 2_000));
    try {
      const res = await fetch(`${API}/${id}`, { headers: { Authorization: authHeader() }, signal: AbortSignal.timeout(5_000) });
      const m = await res.json().catch(() => null);
      if (m?.state === "Sent" || m?.state === "Delivered") return { sent: true };
      if (m?.state === "Failed") {
        const why = m.recipients?.find((r: { error?: string }) => r.error)?.error;
        return { error: `The gateway phone could not send it${why ? `: ${why}` : ""}. Check the SIM's load and signal.` };
      }
    } catch {
      // try again until the time is up
    }
  }
  return null;
}

/**
 * Queue a text on the gateway. With waitMs, waits that long to see the phone send it, and returns
 * `pending` (with the reason) if it is still waiting, so the admin isn't told "sent" for a stuck text.
 */
export async function sendSms(
  phone: string,
  text: string,
  { waitMs = 0 }: { waitMs?: number } = {},
): Promise<{ id: string; pending?: string } | { error: string }> {
  if (!smsConfigured()) return { error: "SMS is not set up yet: add SMSGATE_USERNAME and SMSGATE_PASSWORD." };
  const to = toPhE164(phone);
  if (!to) return { error: `"${phone}" is not a valid Philippine mobile number (09XX XXX XXXX).` };

  try {
    const res = await fetch(API, {
      method: "POST",
      headers: { Authorization: authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({
        textMessage: { text },
        phoneNumbers: [to],
        priority: 100, // alerts skip the app's working hours (default 9 AM–7 PM) and send delays
        ttl: 6 * 3600, // a message the phone can't send within 6 hours is dropped, not sent late
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401) return { error: "SMS gateway rejected the login. Check SMSGATE_USERNAME and SMSGATE_PASSWORD." };
      return { error: `SMS gateway error ${res.status}: ${data?.message || data?.error || "unknown"}` };
    }
    // Accepted by the cloud; the Android phone sends it when it is online
    const id = String(data?.id ?? "");
    if (!waitMs || !id) return { id };
    const outcome = await followUp(id, waitMs);
    if (outcome && "error" in outcome) return outcome;
    if (outcome) return { id };
    return { id, pending: (await gatewayOfflineNote()) ?? "Queued: the gateway phone has not sent it yet. It should go out shortly." };
  } catch (err) {
    return { error: `Could not reach the SMS gateway: ${err instanceof Error ? err.message : String(err)}` };
  }
}
