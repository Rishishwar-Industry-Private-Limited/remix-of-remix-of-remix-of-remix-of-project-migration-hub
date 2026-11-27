-- RILOYD: destructive clean-slate companion to the current schema.sql.
-- WARNING: deletes every table, row, function and policy in the public schema.
-- Use only on a fresh project or one whose old data you no longer need.
-- Login accounts (auth) and uploaded files (storage buckets/objects) are NOT deleted.

DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;
GRANT USAGE ON SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON SCHEMA public TO postgres, service_role;

-- Dependencies on public functions (including app auth/storage policies) are removed
-- by CASCADE and recreated by schema.sql. Managed auth/storage tables are not changed.

-- Leftover migration history from earlier attempts (safe to remove).
DROP SCHEMA IF EXISTS drizzle CASCADE;
