-- Enforce driver (kart) limits at the database level.
-- This fires BEFORE every INSERT on karts, looks up the user's
-- tier from subscriptions, and raises an error if they would
-- exceed their plan limit. No client-side bypass is possible.

create or replace function check_kart_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tier  text;
  v_limit int;
  v_count int;
begin
  select tier into v_tier
  from subscriptions
  where user_id = new.user_id;

  v_limit := case v_tier
    when 'privateer' then 1
    when 'team'      then 5
    when 'pro_team'  then 30
    else 1  -- no subscription row = privateer limit
  end;

  select count(*) into v_count
  from karts
  where user_id = new.user_id;

  if v_count >= v_limit then
    raise exception
      'Driver limit reached (% of % for % plan). Upgrade your plan to add more drivers.',
      v_count, v_limit, coalesce(v_tier, 'privateer');
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_kart_limit on karts;
create trigger enforce_kart_limit
  before insert on karts
  for each row execute function check_kart_limit();
