BEGIN;

ALTER TABLE user_settings
  DROP COLUMN IF EXISTS tour_dismissed_at,
  DROP COLUMN IF EXISTS onboarding_completed_at;

COMMIT;
