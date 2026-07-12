-- Add terms_accepted_at to user_settings for ToS + Privacy Policy acknowledgement (PR6).
--
-- Existing users: left NULL so the app shows a one-time TermsAckModal on next
-- dashboard load. Migration 006 already backfilled rows for every auth.users
-- snapshot at that time (with tour_dismissed_at = NOW()), so no INSERT is
-- needed here — the new column defaults to NULL on those rows.
--
-- New signups: seed_user_settings_on_signup trigger upserts a row with
-- terms_accepted_at = NULL. The email-signup route stamps NOW() after the
-- consent checkbox; Google OAuth signups see the modal on first login.
-- SECURITY DEFINER so it can write into public.user_settings from the auth
-- schema, mirroring migration 004's seed_default_categories pattern.

BEGIN;

ALTER TABLE user_settings
  ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.seed_user_settings_on_signup()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.user_settings (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER seed_user_settings_on_signup
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.seed_user_settings_on_signup();

COMMIT;
