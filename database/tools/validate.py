"""Execute exported setup/update SQL on disposable local Postgres, never the live database.

Requires postgres/initdb/pg_ctl/psql and the sandbox's unprivileged lovable user.
Run after fetch.py, generate.py and split.py. Logs stay in /tmp.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
CAT = Path('/tmp/dbcat')
BOOTSTRAP = """
CREATE ROLE postgres SUPERUSER;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;
CREATE SCHEMA storage;
CREATE SCHEMA extensions;
CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}',
 raw_app_meta_data jsonb DEFAULT '{}', email_confirmed_at timestamptz, created_at timestamptz DEFAULT now(),
 updated_at timestamptz, last_sign_in_at timestamptz, encrypted_password text, aud text, role text);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT nullif(current_setting('request.jwt.claims', true)::jsonb->>'sub', '')::uuid $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}') $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT auth.jwt()->>'role' $$;
CREATE TABLE storage.buckets(id text PRIMARY KEY, name text, public boolean DEFAULT false,
 file_size_limit bigint, allowed_mime_types text[]);
CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text,
 name text, owner uuid, owner_id text, metadata jsonb, created_at timestamptz DEFAULT now(), updated_at timestamptz);
CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
 SELECT (string_to_array($1, '/'))[1:array_length(string_to_array($1, '/'),1)-1] $$;
CREATE FUNCTION storage.filename(text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
 SELECT (string_to_array($1, '/'))[array_length(string_to_array($1, '/'),1)] $$;
CREATE FUNCTION storage.extension(text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
 SELECT reverse(split_part(reverse($1), '.', 1)) $$;
GRANT USAGE ON SCHEMA public, auth, storage, extensions TO anon, authenticated, service_role;
"""


def main():
    work = Path(tempfile.mkdtemp(prefix='riloyd-sql-validation-', dir='/tmp'))
    socket = work / 'socket'
    socket.mkdir()
    # Explicit local socket and user override all inherited managed PG settings.
    env = dict(os.environ, PGHOST=str(socket), PGPORT='55439', PGUSER='sql_validator', PGDATABASE='postgres')
    env.pop('PGPASSWORD', None)
    env.pop('PGSERVICE', None)
    env.pop('PGSERVICEFILE', None)
    unprivileged = ['setpriv', '--reuid=1000', '--regid=1000', '--clear-groups'] if os.getuid() == 0 else []
    if os.getuid() == 0:
        shutil.chown(work, user='lovable', group='lovable')
        shutil.chown(socket, user='lovable', group='lovable')
    def run(args, label):
        result = subprocess.run(args, env=env, text=True, capture_output=True)
        (work / f'{label}.log').write_text(result.stdout + result.stderr)
        if result.returncode:
            raise RuntimeError(f'{label} failed: {result.stderr[-1800:]} (logs: {work})')
        return result.stdout
    def sql(query, label):
        return run(['psql', '-X', '-v', 'ON_ERROR_STOP=1', '-At', '-c', query], label).strip()
    def file(path, label, allowed_warning=None):
        result = run(['psql', '-X', '-v', 'ON_ERROR_STOP=1', '-f', str(ROOT / path)], label)
        logs = (work / f'{label}.log').read_text()
        for warning in ('WARNING:  Skipped ', 'WARNING:  Could not replace ', 'WARNING:  Missing function', 'WARNING:  Left '):
            if warning in logs and (allowed_warning is None or warning + allowed_warning not in logs):
                raise AssertionError(f'{label} silently skipped structure: {work}')
        return result
    started = False
    try:
        run(unprivileged + ['initdb', '-D', str(work / 'data'), '-U', 'sql_validator', '--auth=trust', '--no-locale'], 'initdb')
        run(unprivileged + ['pg_ctl', '-D', str(work / 'data'), '-l', str(work / 'postgres.log'), '-o', f'-k {socket} -p 55439 -h ""', '-w', 'start'], 'start')
        started = True
        sql(BOOTSTRAP, 'managed-schema-stubs')
        file('database/schema.sql', 'fresh-schema')
        tables = json.loads((CAT / 'tables.json').read_text())
        expected_functions = len(json.loads((CAT / 'funcs.json').read_text()))
        actual_tables = sql("SELECT count(*) FROM pg_tables WHERE schemaname='public'", 'table-count')
        assert int(actual_tables) == len(tables), (actual_tables, len(tables))
        count_functions = "SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND NOT EXISTS(SELECT 1 FROM pg_depend d WHERE d.objid=p.oid AND d.deptype='e')"
        assert int(sql(count_functions, 'function-count')) == expected_functions
        catalog_checks = {
            'cols': "SELECT count(*) FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND a.attnum>0 AND NOT a.attisdropped",
            'cons': "SELECT count(*) FROM pg_constraint co JOIN pg_class c ON c.oid=co.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND co.contype IN ('p','u','c','f','x')",
            'idx': "SELECT count(*) FROM pg_indexes i WHERE i.schemaname='public' AND NOT EXISTS(SELECT 1 FROM pg_constraint co JOIN pg_namespace n ON n.oid=co.connamespace WHERE n.nspname='public' AND co.conname=i.indexname)",
            'pol': "SELECT count(*) FROM pg_policies WHERE schemaname IN ('public','storage')",
            'trg': "SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE NOT t.tgisinternal AND (n.nspname='public' OR (n.nspname='auth' AND c.relname='users'))",
        }
        for name, query in catalog_checks.items():
            expected = len(json.loads((CAT / f'{name}.json').read_text()))
            actual = int(sql(query, f'{name}-count'))
            assert actual == expected, (name, actual, expected)
        assert sql("SELECT count(*) FROM pg_tables WHERE schemaname='public' AND NOT rowsecurity", 'rls-check') == '0'
        # Execute the shared public-form check, not just CREATE FUNCTION; PL/pgSQL
        # may accept a damaged statement until its first real invocation.
        sql("""BEGIN;
DO $test$ DECLARE entry uuid; blocked boolean := false;
BEGIN
 entry := public.customer_form_reserve('education-support', 'QA SQL Applicant', 'qa-sql@example.com', '9999900628', false, '', '{}'::jsonb);
 IF entry IS NULL THEN RAISE EXCEPTION 'Reservation did not return an ID'; END IF;
 PERFORM public.customer_form_complete(entry, 'QA-SQL-REFERENCE');
 BEGIN
  PERFORM public.customer_form_reserve('education-support', 'QA SQL Applicant', 'qa-sql@example.com', '9999900628', false, '', '{}'::jsonb);
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM NOT LIKE 'This customer has already submitted this form%' THEN RAISE; END IF;
  blocked := true;
 END;
 IF NOT blocked THEN RAISE EXCEPTION 'Duplicate education form was accepted'; END IF;
END $test$;
ROLLBACK;""", 'education-form-reservation')
        file('database/seed.sql', 'fresh-seed')
        file('database/seed.sql', 'seed-replay')
        assert sql("SELECT count(*) FROM ack_form_counters WHERE last_serial=0", 'counter-check') == '6'
        assert sql("SELECT count(*) FROM request_routes", 'routes-check') == '20'
        assert sql("SELECT count(*) FROM funding_stages WHERE jury_round IN (1,2)", 'jury-check') == '2'
        sql("INSERT INTO ui_translations(source,hinglish) VALUES ('__SQL_PRESERVE__','unchanged')", 'preservation-row')
        before = sql("SELECT md5(string_agg(t::text,'' ORDER BY t::text)) FROM (SELECT to_jsonb(x) t FROM global_settings x UNION ALL SELECT to_jsonb(x) FROM payment_options x) a", 'settings-before')
        file('database/update-all-in-one.sql', 'existing-update')
        file('database/update-all-in-one.sql', 'update-replay')
        assert sql("SELECT hinglish FROM ui_translations WHERE source='__SQL_PRESERVE__'", 'preservation-check') == 'unchanged'
        after = sql("SELECT md5(string_agg(t::text,'' ORDER BY t::text)) FROM (SELECT to_jsonb(x) t FROM global_settings x UNION ALL SELECT to_jsonb(x) FROM payment_options x) a", 'settings-after')
        assert before == after, 'Update changed existing settings/payment rows'
        assert sql("SELECT has_table_privilege('anon','public.education_support_registrations','SELECT')", 'anon-check') == 'f'
        assert sql("SELECT has_table_privilege('service_role','public.inv_funding','INSERT')", 'server-grant-check') == 't'
        file('database/reset.sql', 'reset')
        assert sql("SELECT count(*) FROM pg_tables WHERE schemaname='public'", 'reset-check') == '0'
        for part in ('part-1-tables', 'part-2-functions', 'part-3-rules', 'part-3-rules-permissions'):
            path = ROOT / f'database/parts/{part}.sql'
            assert path.stat().st_size < 1_000_000
            file(path, part)
        assert int(sql(count_functions, 'split-function-count')) == expected_functions
        assert int(sql("SELECT count(*) FROM pg_tables WHERE schemaname='public'", 'split-table-count')) == len(tables)
        file('database/reset.sql', 'reset-before-cloud')
        sql('CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions; CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;', 'cloud-extensions')
        # Fresh Cloud SQL is intentionally transaction-free and belongs in a tool migration.
        run(['psql', '-X', '-v', 'ON_ERROR_STOP=1', '-1', '-f', str(ROOT / 'database/lovable-cloud-fresh-setup.sql')], 'cloud-schema')
        assert int(sql(count_functions, 'cloud-function-count')) == expected_functions
        # Simulate an older database with duplicates and no key: warn, never delete rows.
        sql("ALTER TABLE ui_translations DROP CONSTRAINT ui_translations_pkey; INSERT INTO ui_translations(source,hinglish) VALUES ('__DUPLICATE__','one'),('__DUPLICATE__','two');", 'old-duplicate-rows')
        file('database/update-all-in-one.sql', 'old-duplicate-update', allowed_warning='ui_translations_pkey:')
        assert sql("SELECT count(*) FROM ui_translations WHERE source='__DUPLICATE__'", 'duplicate-preservation-check') == '2'
        print(f'PASS: {len(tables)} tables, {expected_functions} functions; columns/constraints/indexes/policies/triggers match; fresh schema/seed, replay, RLS/grants, row preservation, conflicting old rows, reset, split setup and Cloud bootstrap. Logs: {work}')
    finally:
        if started:
            run(unprivileged + ['pg_ctl', '-D', str(work / 'data'), '-m', 'fast', '-w', 'stop'], 'stop')


if __name__ == '__main__':
    main()