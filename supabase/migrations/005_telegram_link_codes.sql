-- Ephemeral link-code table. Web user generates a code via
-- POST /api/settings/telegram/link-code, then messages the shared
-- bot `/link <code>`. Bot resolves code -> user_id, inserts into
-- telegram_links, deletes the code row.
--
-- Not the same as telegram_links: that table is 1:1 (user_id, telegram_user_id)
-- and permanent. This one is throwaway state with a 15-minute TTL.

BEGIN;

CREATE TABLE telegram_link_codes (
  code       TEXT PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_telegram_link_codes_user_id ON telegram_link_codes (user_id);

ALTER TABLE telegram_link_codes ENABLE ROW LEVEL SECURITY;

-- Web users can generate + read + delete their own codes.
-- Webhook uses service_role (bypasses RLS) to consume codes.
CREATE POLICY "own_link_codes" ON telegram_link_codes
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

COMMIT;
