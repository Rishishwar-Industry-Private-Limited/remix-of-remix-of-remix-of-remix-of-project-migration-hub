DO $loader$
DECLARE
  _sql text;
BEGIN
  -- Part 1: database/lovable-cloud-fresh-setup.sql
  _sql := convert_from(lo_get(17665), 'UTF8');
  IF md5(_sql) <> '4ab5f10f36f7bff2da4ee3c9248ca990' THEN
    RAISE EXCEPTION 'Staged schema file checksum mismatch';
  END IF;
  EXECUTE _sql;
  -- Part 2: letter_gard_can_read + original drizzle migrations 0000-0004 (Letter Gard numbering, receiving, dispatch slips)
  _sql := convert_from(lo_get(23242), 'UTF8');
  IF md5(_sql) <> '696277d71f4618e955365b081d3b9a29' THEN
    RAISE EXCEPTION 'Staged later-changes checksum mismatch';
  END IF;
  EXECUTE _sql;
END
$loader$;