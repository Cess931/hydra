import { NextResponse } from "next/server";
import { db } from "../../lib/supabase";

// Health check: says WHICH settings are present and whether Supabase answers.
// Never returns any secret values.
export async function GET() {
  const url = process.env.SUPABASE_URL ?? "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  let supabase: "ok" | "not configured" | string = "not configured";
  const sb = db();
  if (sb) {
    const { error } = await sb.from("farmers").select("id", { head: true, count: "exact" });
    supabase = error ? `error: ${error.message}` : "ok";
  }
  return NextResponse.json({
    env: {
      SUPABASE_URL: url ? (/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url.trim()) ? "set" : "set but not a valid Supabase URL") : "missing",
      SUPABASE_SERVICE_ROLE_KEY: key ? `set (${key.length} chars)` : "missing",
      RESEND_API_KEY: process.env.RESEND_API_KEY ? "set" : "missing",
      GMAIL: process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD ? "set" : "missing",
      SMS_GATEWAY: process.env.SMSGATE_USERNAME && process.env.SMSGATE_PASSWORD ? "set" : "missing",
    },
    supabase,
    // Project ID is part of the public URL, not a secret
    supabaseProject: url.match(/^https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1] ?? null,
  });
}
