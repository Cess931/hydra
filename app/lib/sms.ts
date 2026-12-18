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

export async function sendSms(phone: string, text: string): Promise<{ id: string } | { error: string }> {
  if (!smsConfigured()) return { error: "SMS is not set up yet: add SMSGATE_USERNAME and SMSGATE_PASSWORD." };
  const to = toPhE164(phone);
  if (!to) return { error: `"${phone}" is not a valid Philippine mobile number (09XX XXX XXXX).` };

  const auth = Buffer.from(`${process.env.SMSGATE_USERNAME}:${process.env.SMSGATE_PASSWORD}`).toString("base64");
  try {
    const res = await fetch(API, {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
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
    return { id: String(data?.id ?? "") };
  } catch (err) {
    return { error: `Could not reach the SMS gateway: ${err instanceof Error ? err.message : String(err)}` };
  }
}
