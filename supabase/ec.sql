-- Adds EC to the live sensor readings. Paste into Supabase: SQL Editor -> New query -> Run
alter table public.sensor_readings add column if not exists ec real;         -- mS/cm at 25 C
alter table public.sensor_readings add column if not exists ec_voltage real; -- raw sensor voltage
notify pgrst, 'reload schema';
