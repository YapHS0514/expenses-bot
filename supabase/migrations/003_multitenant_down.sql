-- Reverse of 003_multitenant.sql.
-- Restores the pre-migration schema shape: no user_id columns, no telegram_links,
-- old placeholder RLS policies, user_settings PK on telegram_user_id, categories.name globally UNIQUE.
--
-- WARNING: this drops telegram_links and user_id columns. Category rows that
-- were duplicated during 003 are collapsed back to a single row per name.
-- Run this only if 003 has just been applied and you need to roll back.

BEGIN;

-- 1. Drop new RLS policies + telegram_links table.
DROP POLICY IF EXISTS "own_expenses"       ON expenses;
DROP POLICY IF EXISTS "own_categories"     ON categories;
DROP POLICY IF EXISTS "own_user_settings"  ON user_settings;
DROP POLICY IF EXISTS "own_telegram_link"  ON telegram_links;

DROP TABLE IF EXISTS telegram_links;

-- 2. Collapse duplicated categories back to unique-by-name.
--    Keep the earliest row per name (deterministic on created_at, id).
DELETE FROM categories a
USING categories b
WHERE a.name = b.name
  AND (a.created_at, a.id) > (b.created_at, b.id);

-- 3. Restore categories.name UNIQUE globally.
ALTER TABLE categories DROP CONSTRAINT categories_user_name_key;
ALTER TABLE categories ADD CONSTRAINT categories_name_key UNIQUE (name);

-- 4. Restore user_settings shape: bring back telegram_user_id column, PK on it.
ALTER TABLE user_settings ADD COLUMN telegram_user_id BIGINT;
UPDATE user_settings us
   SET telegram_user_id = tl.telegram_user_id
  FROM (SELECT 1818855015::bigint AS telegram_user_id,
               '9c774a1f-3910-4d2e-a238-01563d2b80d9'::uuid AS user_id) tl
 WHERE us.user_id = tl.user_id;
-- Rows without a known Telegram id are dropped (rollback is best-effort).
DELETE FROM user_settings WHERE telegram_user_id IS NULL;
ALTER TABLE user_settings ALTER COLUMN telegram_user_id SET NOT NULL;
ALTER TABLE user_settings DROP CONSTRAINT user_settings_pkey;
ALTER TABLE user_settings ADD PRIMARY KEY (telegram_user_id);

-- 5. Drop new indexes.
DROP INDEX IF EXISTS idx_expenses_user_active;
DROP INDEX IF EXISTS idx_categories_user_id;

-- 6. Drop user_id columns.
ALTER TABLE expenses      DROP COLUMN user_id;
ALTER TABLE categories    DROP COLUMN user_id;
ALTER TABLE user_settings DROP COLUMN user_id;

-- 7. Restore the old placeholder RLS policies.
CREATE POLICY "auth_users_all_expenses"
  ON expenses FOR ALL TO authenticated
  USING (deleted_at IS NULL);

CREATE POLICY "auth_users_settings"
  ON user_settings FOR ALL TO authenticated
  USING (true);

CREATE POLICY "auth_users_read_categories"
  ON categories FOR SELECT TO authenticated USING (true);

COMMIT;
