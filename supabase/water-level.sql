-- Adds water level to the live sensor readings. Paste into Supabase: SQL Editor -> New query -> Run
alter table public.sensor_readings add column if not exists water_level real;    -- percent full
alter table public.sensor_readings add column if not exists water_distance real; -- cm from sensor to water
notify pgrst, 'reload schema';
