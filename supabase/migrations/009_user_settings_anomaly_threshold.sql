-- Add anomaly_threshold to user_settings for the Analytics anomaly flag.
--
-- One number per user, compared against the raw expenses.amount with NO FX
-- conversion — a threshold of 100.00 means "flag anything >= 100" whether the
-- row is SGD or MYR. The app has no exchange-rate concept anywhere and the
-- currency toggle is a mandatory single-select, so a scan is always scoped to
-- one currency at a time.
--
-- NUMERIC(10,2) mirrors expenses.amount (001_initial_schema.sql) so a threshold
-- can always be compared against any storable amount.
--
-- NOT NULL DEFAULT 100.00 backfills every existing row, so reads never have to
-- handle a null. A missing row (legacy users predating the seed trigger) is
-- still possible — the service layer falls back to the same default.

BEGIN;

ALTER TABLE user_settings
  ADD COLUMN IF NOT EXISTS anomaly_threshold NUMERIC(10, 2)
    NOT NULL DEFAULT 100.00
    CHECK (anomaly_threshold > 0);

COMMIT;
