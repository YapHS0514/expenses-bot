-- Relay state. Timestamps are epoch milliseconds.

-- One row per Sentry issue. Re-armed (reclaimable) after REARM_DAYS so a
-- regression of an old issue gets a fresh run.
CREATE TABLE IF NOT EXISTS issues (
  issue_id    TEXT PRIMARY KEY,
  cluster_key TEXT NOT NULL,
  status      TEXT NOT NULL,
  detail      TEXT,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

-- Which issue currently owns a root-cause cluster (G4). Ownership expires
-- after CLUSTER_WINDOW_HOURS.
CREATE TABLE IF NOT EXISTS clusters (
  cluster_key TEXT PRIMARY KEY,
  issue_id    TEXT NOT NULL,
  claimed_at  INTEGER NOT NULL
);

-- Routine fires per UTC day, enforced against DAILY_CAP.
CREATE TABLE IF NOT EXISTS daily_runs (
  day   TEXT PRIMARY KEY,
  count INTEGER NOT NULL
);
