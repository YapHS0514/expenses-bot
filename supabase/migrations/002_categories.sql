CREATE TABLE categories (
  id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name       TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO categories (name) VALUES
  ('food'), ('grocery'), ('facial'), ('transport'), ('miscellaneous');

ALTER TABLE categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "auth_users_read_categories"
  ON categories FOR SELECT TO authenticated USING (true);

-- Backend uses service_role key for writes (bypasses RLS), same as expenses/user_settings
-- Note: expenses.category remains a plain TEXT column (no FK) — deleting a category
-- does not touch historical rows; they keep their stored string (soft-delete philosophy).
