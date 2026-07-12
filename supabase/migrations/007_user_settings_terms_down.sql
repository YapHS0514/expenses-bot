BEGIN;

DROP TRIGGER IF EXISTS seed_user_settings_on_signup ON auth.users;
DROP FUNCTION IF EXISTS public.seed_user_settings_on_signup();

ALTER TABLE user_settings
  DROP COLUMN IF EXISTS terms_accepted_at;

COMMIT;
