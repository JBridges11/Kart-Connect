-- Stores user-corrected start/finish line positions per track.
-- track_key is a stable identifier derived from the GPS centroid of the circuit,
-- formatted as "lat3dp_lon3dp" (3 decimal places ≈ 100 m precision).
create table if not exists track_sf_positions (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null references auth.users(id) on delete cascade,
  track_key  text        not null,
  sf_lat     float8      not null,
  sf_lon     float8      not null,
  updated_at timestamptz not null default now(),
  unique (user_id, track_key)
);

alter table track_sf_positions enable row level security;

create policy "Users manage their own SF positions"
  on track_sf_positions for all
  using  (auth.uid() = user_id)
  with check (auth.uid() = user_id);
