-- HydroSense admin accounts — paste into Supabase SQL Editor and Run
create table if not exists public.admins (
  id            uuid primary key default gen_random_uuid(),
  username      text not null unique check (username = lower(username)),
  password_hash text not null,               -- scrypt hash, never the plain password
  created_at    timestamptz not null default now()
);
alter table public.admins enable row level security;   -- no policies: public keys can't read it
grant select, insert, update, delete on public.admins to service_role;

-- Then create or change an admin from the project folder:
--   node scripts/create-admin.mjs <username> <password>
