-- driver_name, chassis_number, and engine_make are on the karts table but were also
-- added to the Setup TypeScript type and are included in every setup INSERT payload.
-- Without these columns the INSERT fails with PGRST204 and no setup row is created.
alter table setups
  add column if not exists driver_name    text,
  add column if not exists chassis_number text,
  add column if not exists engine_make    text;
