BEGIN;

DROP POLICY IF EXISTS "own_link_codes" ON telegram_link_codes;
DROP TABLE IF EXISTS telegram_link_codes;

COMMIT;
