  -- Adds the refill pump's status to the live sensor readings. Paste into Supabase: SQL Editor -> New query -> Run
  alter table public.sensor_readings add column if not exists pump boolean;   -- true = pump running
  alter table public.sensor_readings add column if not exists pump_note text; -- what the pump is doing, e.g. "refilling", "level ok"
  notify pgrst, 'reload schema';
