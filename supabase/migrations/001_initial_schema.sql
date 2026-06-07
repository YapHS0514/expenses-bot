-- Enable UUID extension (already on Supabase by default, but safe to re-run)
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE expenses (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  category         TEXT NOT NULL,
  amount           NUMERIC(10, 2) NOT NULL,
  currency         TEXT NOT NULL DEFAULT 'SGD' CHECK (currency IN ('SGD', 'MYR')),
  description      TEXT,
  source           TEXT NOT NULL DEFAULT 'web' CHECK (source IN ('telegram', 'web')),
  telegram_user_id BIGINT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at       TIMESTAMPTZ
);

CREATE TABLE user_settings (
  telegram_user_id BIGINT PRIMARY KEY,
  default_currency TEXT NOT NULL DEFAULT 'SGD' CHECK (default_currency IN ('SGD', 'MYR')),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER expenses_updated_at
  BEFORE UPDATE ON expenses
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER user_settings_updated_at
  BEFORE UPDATE ON user_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX idx_expenses_active    ON expenses (created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_expenses_category  ON expenses (category)        WHERE deleted_at IS NULL;
CREATE INDEX idx_expenses_currency  ON expenses (currency)        WHERE deleted_at IS NULL;
CREATE INDEX idx_expenses_tg_user   ON expenses (telegram_user_id) WHERE deleted_at IS NULL;

ALTER TABLE expenses     ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_settings ENABLE ROW LEVEL SECURITY;

-- Web dashboard: authenticated Supabase users see all active expenses
CREATE POLICY "auth_users_all_expenses"
  ON expenses FOR ALL TO authenticated
  USING (deleted_at IS NULL);

-- user_settings: authenticated users can read/write
CREATE POLICY "auth_users_settings"
  ON user_settings FOR ALL TO authenticated
  USING (true);

-- Backend uses service_role key and bypasses RLS entirely
