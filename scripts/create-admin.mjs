// Create or update a HydroSense admin in Supabase (password stored as a scrypt hash).
// Usage (from the project folder):  node scripts/create-admin.mjs admin "your-password"
import { readFileSync } from "node:fs";
import { randomBytes, scryptSync } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const [username, password] = process.argv.slice(2);
if (!username || !password) {
  console.error('Usage: node scripts/create-admin.mjs <username> "<password>"');
  process.exit(1);
}
for (const line of readFileSync(".env.local", "utf8").split("\n")) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
  process.exit(1);
}
const salt = randomBytes(16).toString("hex");
const hash = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex");
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const { error } = await sb
  .from("admins")
  .upsert({ username: username.trim().toLowerCase(), password_hash: `scrypt$16384$${salt}$${hash}` }, { onConflict: "username" });
console.log(error ? `✗ ${error.message}` : `✓ admin "${username.trim().toLowerCase()}" saved to Supabase`);
