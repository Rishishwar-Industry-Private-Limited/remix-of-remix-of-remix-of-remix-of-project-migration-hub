DO $loader$
DECLARE
  _sql text;
BEGIN
  -- Body: valuation table, database/update-2026-11-26-letter-gard-letterhead.sql,
  -- update-2026-11-27-letter-centralized-numbering.sql, update-2026-11-27-letter-issue-policy.sql,
  -- latest letter_gard_act (drizzle 0001), and the registration / grants / valuation / template-access additions.
  _sql := convert_from(lo_get(28824), 'UTF8');
  IF md5(_sql) <> '63f0aad98977ffa4d7d2529219825f6e' THEN
    RAISE EXCEPTION 'Staged SQL checksum mismatch';
  END IF;
  EXECUTE _sql;
END
$loader$;