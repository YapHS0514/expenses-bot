-- Reverse 009_user_settings_anomaly_threshold.
--
-- Destructive: drops every user's configured anomaly threshold. The column is
-- pure preference data (no other table references it), so there is nothing to
-- cascade — but the values are not recoverable after this runs.

BEGIN;

ALTER TABLE user_settings
  DROP COLUMN IF EXISTS anomaly_threshold;

COMMIT;
