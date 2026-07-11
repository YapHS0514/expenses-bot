-- Extend user_settings with UI-state columns for the onboarding tour (PR5).
-- PR6 will add terms_ack_at to the same table for ToS acknowledgement.
--
-- user_settings today: default_currency + updated_at + user_id (PK). Only
-- populated when a user changes their currency, so most existing users have
-- no row. Backfill inserts a row with tour_dismissed_at = NOW() for every
-- existing user so they don't see the tour on next login.

BEGIN;

ALTER TABLE user_settings
  ADD COLUMN IF NOT EXISTS onboarding_completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS tour_dismissed_at       TIMESTAMPTZ;

-- Backfill: for existing users, mark the tour dismissed so they don't
-- see it on next login. Users with an existing row (currency-set) also get
-- the flag stamped. New signups (no row) will see the tour.
INSERT INTO user_settings (user_id, tour_dismissed_at)
SELECT id, NOW() FROM auth.users
ON CONFLICT (user_id) DO UPDATE
  SET tour_dismissed_at = COALESCE(user_settings.tour_dismissed_at, NOW());

COMMIT;
