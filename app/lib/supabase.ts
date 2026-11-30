// Server-only Supabase client (uses the service role key — never send it to the browser)
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null | undefined;

/** Returns the Supabase client, or null when SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY aren't set */
export function db(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  client = url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  return client;
}

export const SNAPSHOT_BUCKET = "plant-snapshots";
