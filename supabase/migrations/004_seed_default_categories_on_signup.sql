-- Seed 5 default categories for every new auth.users signup.
-- SECURITY DEFINER so the trigger can INSERT into public.categories from the
-- auth schema (which regular users don't have write access to).
-- Idempotent: ON CONFLICT DO NOTHING handles re-signup or backfill runs.

CREATE OR REPLACE FUNCTION public.seed_default_categories()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.categories (user_id, name)
  VALUES
    (NEW.id, 'entertainment'),
    (NEW.id, 'food'),
    (NEW.id, 'travel'),
    (NEW.id, 'transport'),
    (NEW.id, 'bills')
  ON CONFLICT (user_id, name) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER seed_default_categories_on_signup
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.seed_default_categories();
