-- HydroSense schema — paste into Supabase: SQL Editor → New query → Run
-- All tables are accessed only by the HydroSense server (service role).
-- RLS is ON with no policies, so the public anon key cannot read or write anything.

-- Farmer accounts (created by the admin) -----------------------------------
create table if not exists public.farmers (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  email       text not null,
  phone       text not null default '',
  farm        text not null default '',
  system_id   text not null unique,
  qr_token    text not null unique,          -- secret inside the QR badge
  camera_host text,                          -- DroidCam phone IP (set by admin)
  camera_port integer,
  created_at  timestamptz not null default now()
);
create unique index if not exists farmers_email_lower_idx on public.farmers (lower(email));

-- Snapshot AI readings (one per minute while the camera is live) -----------
create table if not exists public.plant_readings (
  id            bigint generated always as identity primary key,
  system_id     text not null references public.farmers(system_id) on delete cascade on update cascade,
  taken_at      timestamptz not null default now(),
  health        real not null,
  dryness       real not null,
  exact_dryness real not null,
  green_pct     real not null,
  yellow_pct    real not null,
  brown_pct     real not null,
  coverage      real not null,
  level         text not null check (level in ('healthy','mild','moderate','severe','none'))
);
create index if not exists plant_readings_system_time_idx on public.plant_readings (system_id, taken_at desc);

-- Snapshot pictures (files live in the private "plant-snapshots" bucket) ---
create table if not exists public.plant_snapshots (
  id            uuid primary key default gen_random_uuid(),
  system_id     text not null references public.farmers(system_id) on delete cascade on update cascade,
  taken_at      timestamptz not null default now(),
  image_path    text not null,
  overlay_path  text not null,
  health        real not null,
  dryness       real not null,
  exact_dryness real not null,
  green_pct     real not null,
  yellow_pct    real not null,
  brown_pct     real not null,
  coverage      real not null,
  level         text not null
);
create index if not exists plant_snapshots_system_time_idx on public.plant_snapshots (system_id, taken_at desc);

-- Every email the system sends --------------------------------------------
create table if not exists public.email_log (
  id         uuid primary key default gen_random_uuid(),
  sent_at    timestamptz not null default now(),
  to_email   text not null,
  name       text,
  subject    text not null,
  kind       text not null check (kind in ('admin-alert','alert','plant-auto','plant-manual')),
  status     text not null check (status in ('sent','failed')),
  error      text,
  resend_id  text
);
create index if not exists email_log_sent_idx on public.email_log (sent_at desc);

-- Live water readings from the ESP32 (one row per second, kept 7 days) ------
create table if not exists public.sensor_readings (
  id         bigint generated always as identity primary key,
  system_id  text not null references public.farmers(system_id) on delete cascade on update cascade,
  ph         real,
  temp       real,
  ph_voltage real,
  ec         real,  -- mS/cm at 25 C
  ec_voltage real,
  water_level real,    -- percent full
  water_distance real, -- cm from sensor to water
  created_at timestamptz not null default now()
);
alter table public.sensor_readings add column if not exists ec real;
alter table public.sensor_readings add column if not exists ec_voltage real;
alter table public.sensor_readings add column if not exists water_level real;
alter table public.sensor_readings add column if not exists water_distance real;
create index if not exists sensor_readings_system_time_idx on public.sensor_readings (system_id, created_at desc);
alter table public.sensor_readings enable row level security;

-- Lock everything down: only the server's service role key can access ------
alter table public.farmers         enable row level security;
alter table public.plant_readings  enable row level security;
alter table public.plant_snapshots enable row level security;
alter table public.email_log       enable row level security;

-- Private storage bucket for snapshot images (max 1 MB per file, JPEG only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('plant-snapshots', 'plant-snapshots', false, 1048576, array['image/jpeg'])
on conflict (id) do nothing;
