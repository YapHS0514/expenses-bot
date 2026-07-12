-- Per-user scratch table for stateful Telegram bot commands.
--
-- Telegram is stateless — when /remove or /edit hit a short-UUID prefix
-- collision, we can't finish the action in one round-trip. This table stores
-- the pending intent between the ambiguous command and the follow-up
-- /choose N so the bot survives Fly.io machine restarts mid-disambiguation.
--
-- PK on telegram_user_id → new pending command UPSERTs, overwriting any
-- earlier unfinished slot (no cleanup needed for "user changed their mind").
-- 15-min TTL enforced on read; opportunistic reap of stale rows on write.
-- Service-role only, no RLS — it's a bot-scratch table not touched by RLS.

BEGIN;

CREATE TABLE bot_pending_actions (
  telegram_user_id BIGINT PRIMARY KEY,
  action TEXT NOT NULL CHECK (action IN ('remove', 'edit_view', 'edit_update')),
  candidate_ids UUID[] NOT NULL,
  edit_payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX bot_pending_actions_created_at_idx
  ON bot_pending_actions (created_at);

COMMIT;
