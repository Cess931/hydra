// Log of every email the system sends — Supabase table "email_log" when configured,
// otherwise data/email-log.json.
import { randomUUID } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { db } from "./supabase";

export type EmailLogEntry = {
  id: string;
  sentAt: number;
  to: string;
  name?: string;
  subject: string;
  kind: "admin-alert" | "alert" | "plant-auto" | "plant-manual";
  status: "sent" | "failed";
  error?: string;
  resendId?: string;
};

const FILE = path.join(process.cwd(), "data", "email-log.json");
const MAX = 1000;

type Row = {
  id: string;
  sent_at: string;
  to_email: string;
  name: string | null;
  subject: string;
  kind: EmailLogEntry["kind"];
  status: EmailLogEntry["status"];
  error: string | null;
  resend_id: string | null;
};

export async function readEmailLog(): Promise<EmailLogEntry[]> {
  const sb = db();
  if (sb) {
    const { data, error } = await sb.from("email_log").select("*").order("sent_at", { ascending: false }).limit(MAX);
    if (error) throw new Error(`Could not load email log: ${error.message}`);
    return (data as Row[]).map((r) => ({
      id: r.id,
      sentAt: new Date(r.sent_at).getTime(),
      to: r.to_email,
      name: r.name ?? undefined,
      subject: r.subject,
      kind: r.kind,
      status: r.status,
      error: r.error ?? undefined,
      resendId: r.resend_id ?? undefined,
    }));
  }
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8"));
  } catch {
    return [];
  }
}

export async function logEmail(entry: Omit<EmailLogEntry, "id" | "sentAt">) {
  try {
    const sb = db();
    if (sb) {
      await sb.from("email_log").insert({
        to_email: entry.to,
        name: entry.name ?? null,
        subject: entry.subject,
        kind: entry.kind,
        status: entry.status,
        error: entry.error ?? null,
        resend_id: entry.resendId ?? null,
      });
      return;
    }
    const log = await readEmailLog();
    log.unshift({ ...entry, id: randomUUID(), sentAt: Date.now() });
    await fs.mkdir(path.dirname(FILE), { recursive: true });
    await fs.writeFile(FILE, JSON.stringify(log.slice(0, MAX), null, 2));
  } catch {
    // logging must never break sending
  }
}

/** Deletes the whole log, or only the entries with one status (e.g. "failed") */
export async function clearEmailLog(status?: EmailLogEntry["status"]) {
  const sb = db();
  if (sb) {
    const q = sb.from("email_log").delete();
    const { error } = await (status ? q.eq("status", status) : q.not("id", "is", null));
    if (error) throw new Error(`Could not clear email log: ${error.message}`);
    return;
  }
  const keep = status ? (await readEmailLog()).filter((e) => e.status !== status) : [];
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  await fs.writeFile(FILE, JSON.stringify(keep, null, 2));
}
