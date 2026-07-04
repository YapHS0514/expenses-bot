-- Multi-tenant / RLS enforcement.
-- Adds user_id (FK -> auth.users) to expenses, categories, user_settings.
-- Creates telegram_links for webhook -> user_id resolution.
-- Backfills existing rows for two known owners:
--   main:      9c774a1f-3910-4d2e-a238-01563d2b80d9  (telegram_user_id 1818855015)
--   playwright:9e5a0380-d3d8-4913-bfa5-4c18fa725e07  (source=web, no telegram_user_id)
-- Replaces the old placeholder RLS policies (which let any authenticated user
-- read every row) with real per-user policies keyed on auth.uid().

BEGIN;

-- 1. Add user_id columns (nullable, so backfill can run).
ALTER TABLE expenses      ADD COLUMN user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE categories    ADD COLUMN user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE user_settings ADD COLUMN user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;

-- 1a. Drop old global-UNIQUE on categories.name BEFORE duplicating rows.
--     (Otherwise inserting a second 'food' row for the playwright user would collide.)
ALTER TABLE categories DROP CONSTRAINT categories_name_key;

-- 2. Backfill categories: duplicate all 10 seed rows for both users (option b).
--    Existing rows (user_id IS NULL) are then deleted.
INSERT INTO categories (user_id, name)
SELECT '9c774a1f-3910-4d2e-a238-01563d2b80d9'::uuid, name
FROM categories WHERE user_id IS NULL;

INSERT INTO categories (user_id, name)
SELECT '9e5a0380-d3d8-4913-bfa5-4c18fa725e07'::uuid, name
FROM categories WHERE user_id IS NULL;

DELETE FROM categories WHERE user_id IS NULL;

-- 3. Backfill expenses: telegram rows -> main user, web rows -> playwright user.
UPDATE expenses
   SET user_id = '9c774a1f-3910-4d2e-a238-01563d2b80d9'
 WHERE telegram_user_id = 1818855015;

UPDATE expenses
   SET user_id = '9e5a0380-d3d8-4913-bfa5-4c18fa725e07'
 WHERE telegram_user_id IS NULL;

-- 4. Backfill user_settings (single existing row: telegram_user_id 1818855015).
UPDATE user_settings
   SET user_id = '9c774a1f-3910-4d2e-a238-01563d2b80d9'
 WHERE telegram_user_id = 1818855015;

-- 5. Enforce NOT NULL now that everything is backfilled.
ALTER TABLE expenses      ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE categories    ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE user_settings ALTER COLUMN user_id SET NOT NULL;

-- 6. Re-key user_settings: drop old PK on telegram_user_id, PK is now user_id.
--    telegram_user_id is no longer the identity — it's resolved via telegram_links.
ALTER TABLE user_settings DROP CONSTRAINT user_settings_pkey;
ALTER TABLE user_settings DROP COLUMN telegram_user_id;
ALTER TABLE user_settings ADD PRIMARY KEY (user_id);

-- 7. Categories: add per-user UNIQUE (the old global UNIQUE was dropped in step 1a).
ALTER TABLE categories ADD CONSTRAINT categories_user_name_key UNIQUE (user_id, name);

-- 8. Indexes for user_id lookups (partial for expenses to stay soft-delete aware).
CREATE INDEX idx_expenses_user_active
  ON expenses (user_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_categories_user_id ON categories (user_id);

-- 9. telegram_links: webhook resolves from_.id -> user_id.
CREATE TABLE telegram_links (
  user_id          UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  telegram_user_id BIGINT NOT NULL UNIQUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_telegram_links_tg_user ON telegram_links (telegram_user_id);

-- Seed link for the main user's existing Telegram account.
INSERT INTO telegram_links (user_id, telegram_user_id)
VALUES ('9c774a1f-3910-4d2e-a238-01563d2b80d9', 1818855015);

-- 10. Replace placeholder RLS policies with real per-user policies.
DROP POLICY IF EXISTS "auth_users_all_expenses"    ON expenses;
DROP POLICY IF EXISTS "auth_users_read_expenses"   ON expenses;
DROP POLICY IF EXISTS "auth_users_settings"        ON user_settings;
DROP POLICY IF EXISTS "auth_users_read_categories" ON categories;

ALTER TABLE telegram_links ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own_expenses" ON expenses
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "own_categories" ON categories
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "own_user_settings" ON user_settings
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "own_telegram_link" ON telegram_links
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

COMMIT;
