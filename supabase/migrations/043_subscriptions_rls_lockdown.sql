-- Harden the subscriptions table:
-- 1. Replace the "for all" policy with SELECT-only for authenticated users.
--    All writes now go through edge functions using the service-role key,
--    which bypass RLS entirely — so no extra INSERT/UPDATE policies are needed.
-- 2. Add a SECURITY DEFINER function that the client can call via RPC to stamp
--    the delete-cooldown timestamp. This is the only write the client is allowed
--    to trigger, and it can only ever update the caller's own row.

-- ── Drop the old overly-permissive policy ────────────────────────────────────
drop policy if exists "own subscriptions" on subscriptions;

-- ── Users may only read their own subscription row ───────────────────────────
create policy "read own subscription" on subscriptions
  for select using (auth.uid() = user_id);

-- ── Safe RPC for stamping the delete cooldown ────────────────────────────────
-- SECURITY DEFINER: runs as the function owner (postgres), not the calling user,
-- so it can write to subscriptions despite the user's SELECT-only RLS.
-- The WHERE clause guarantees it can only ever touch the caller's own row.
create or replace function stamp_kart_deleted_cooldown()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update subscriptions
  set last_kart_deleted_at = now()
  where user_id = auth.uid();
end;
$$;

revoke execute on function stamp_kart_deleted_cooldown() from public;
grant  execute on function stamp_kart_deleted_cooldown() to authenticated;
