-- 046: Fix subscription column defaults
--
-- Problems fixed:
--   1. status DEFAULT 'trialing' gave free app access to anyone who clicked
--      Subscribe but never paid. 'incomplete' grants no access and does not
--      block the user from retrying checkout.
--   2. trial_start / trial_end had made-up defaults (now() / now()+14 days)
--      that were never overwritten with real Stripe values, causing the app
--      to show wrong trial countdowns. Making them nullable lets paid
--      subscriptions store NULL (Stripe returns null trial_end for non-trials)
--      and forces the webhook to be the only source of truth.
--
-- Requires: migration 045 (status constraint) already applied.
-- The constraint added in 045 already includes 'incomplete' as a valid value.

ALTER TABLE subscriptions
  ALTER COLUMN status      SET DEFAULT 'incomplete',
  ALTER COLUMN trial_start DROP DEFAULT,
  ALTER COLUMN trial_start DROP NOT NULL,
  ALTER COLUMN trial_end   DROP DEFAULT,
  ALTER COLUMN trial_end   DROP NOT NULL;
