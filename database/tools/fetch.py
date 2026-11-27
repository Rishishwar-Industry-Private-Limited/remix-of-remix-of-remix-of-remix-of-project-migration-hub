# Reads the live app database STRUCTURE (no rows) into /tmp/dbcat/*.json for generate.py.
# Run inside the Lovable sandbox: python3 database/tools/fetch.py
import os; os.makedirs("/tmp/dbcat", exist_ok=True)
import json, subprocess, sys
from catalog_safety import assert_unredacted
Q = {
"ext": "select extname, extversion, n.nspname from pg_extension e join pg_namespace n on n.oid=e.extnamespace order by 1",
"enum": "select t.typname, array_agg(e.enumlabel::text order by e.enumsortorder) labels from pg_type t join pg_enum e on e.enumtypid=t.oid join pg_namespace n on n.oid=t.typnamespace where n.nspname='public' group by 1 order by 1",
"othertypes": "select t.typname, t.typtype from pg_type t join pg_namespace n on n.oid=t.typnamespace where n.nspname='public' and t.typtype in ('c','d') and not exists (select 1 from pg_class c where c.reltype=t.oid)",
"seq": "select s.sequencename, s.data_type::text, s.start_value::text, s.increment_by::text, s.min_value::text, s.max_value::text, s.cycle from pg_sequences s where s.schemaname='public' and not exists (select 1 from pg_depend d join pg_class c on c.oid=d.objid where c.relname=s.sequencename and d.deptype='i')",
"tables": "select c.relname, c.relkind::text, c.relrowsecurity, c.relforcerowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p') order by 1",
"cols": "select c.relname, a.attnum, a.attname, format_type(a.atttypid,a.atttypmod) typ, a.attnotnull, pg_get_expr(d.adbin,d.adrelid) def, a.attgenerated::text gen, a.attidentity::text ident from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where n.nspname='public' and c.relkind in ('r','p') and a.attnum>0 and not a.attisdropped order by c.relname, a.attnum",
"cons": "select co.conname, c.relname, co.contype::text, pg_get_constraintdef(co.oid) def from pg_constraint co join pg_class c on c.oid=co.conrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and co.contype in ('p','u','c','f','x') order by case co.contype when 'p' then 0 when 'u' then 1 when 'x' then 2 when 'c' then 3 else 4 end, c.relname, co.conname",
"idx": "select i.indexname, i.tablename, i.indexdef from pg_indexes i where i.schemaname='public' and not exists (select 1 from pg_constraint co join pg_namespace n on n.oid=co.connamespace where n.nspname='public' and co.conname=i.indexname) order by 2,1",
"views": "select c.relname, c.relkind::text, pg_get_viewdef(c.oid, true) def, c.reloptions from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('v','m') order by 1",
"funcs": "select p.proname, pg_get_function_identity_arguments(p.oid) args, pg_get_functiondef(p.oid) def, p.prokind::text, coalesce(p.proacl::text[], '{}') acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prokind in ('f','p') and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e') order by 1,2",
"pol": "select schemaname, tablename, policyname, permissive, roles::text[] roles, cmd, qual, with_check from pg_policies where schemaname in ('public','storage') order by 1,2,3",
"trg": "select n.nspname, c.relname, t.tgname, pg_get_triggerdef(t.oid) def from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where not t.tgisinternal and (n.nspname='public' or (n.nspname='auth' and c.relname='users')) and not exists (select 1 from pg_depend d where d.objid=t.oid and d.deptype='e') order by 1,2,3",
"relacl": "select c.relname, c.relkind::text, coalesce(c.relacl::text[], '{}') acl from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p','v','m','S') order by 1",
"colacl": "select c.relname, a.attname, a.attacl::text[] acl from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and a.attacl is not null and a.attnum>0 order by 1,2",
"buckets": "select id, name, public, file_size_limit, allowed_mime_types from storage.buckets order by 1",
"pub": "select schemaname, tablename from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' order by 2",
"comments": "select c.relname, a.attname, d.description from pg_description d join pg_class c on c.oid=d.objoid join pg_namespace n on n.oid=c.relnamespace left join pg_attribute a on a.attrelid=c.oid and a.attnum=d.objsubid where n.nspname='public' and c.relkind in ('r','p','v') and d.classoid='pg_class'::regclass order by 1,2",
"relpriv":"select c.relname, c.relkind::text, r.rolname grantee, a.privilege_type from pg_class c join pg_namespace n on n.oid=c.relnamespace, aclexplode(c.relacl) a join pg_roles r on r.oid=a.grantee where n.nspname='public' and c.relkind in ('r','p','v','m','S') and r.rolname in ('anon','authenticated','service_role') order by 1,3,4",
"colpriv":"select c.relname, at.attname, r.rolname grantee, a.privilege_type from pg_attribute at join pg_class c on c.oid=at.attrelid join pg_namespace n on n.oid=c.relnamespace, aclexplode(at.attacl) a join pg_roles r on r.oid=a.grantee where n.nspname='public' and at.attacl is not null and r.rolname in ('anon','authenticated','service_role') order by 1,3,4,2",
"funcpriv":"select p.proname, pg_get_function_identity_arguments(p.oid) args, coalesce(r.rolname,'PUBLIC') grantee from pg_proc p join pg_namespace n on n.oid=p.pronamespace, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a left join pg_roles r on r.oid=a.grantee where n.nspname='public' and p.prokind in ('f','p') and (r.rolname in ('anon','authenticated','service_role') or a.grantee=0) order by 1,2,3",
}
only = sys.argv[1:] or list(Q)
failed = []
for k in only:
    r = subprocess.run(["lovable","supabase","query",Q[k],"--json","--timeout","180s"],capture_output=True,text=True)
    if r.returncode:
        print(k,"FAIL",r.stderr[:500]); failed.append(k)
        try: os.remove(f'/tmp/dbcat/{k}.json')
        except FileNotFoundError: pass
        continue
    rows = json.loads(r.stdout)["rows"]
    try:
        assert_unredacted(rows, k)
    except ValueError as error:
        print(k, "FAIL", str(error)); failed.append(k)
        try: os.remove(f'/tmp/dbcat/{k}.json')
        except FileNotFoundError: pass
        continue
    json.dump(rows, open(f"/tmp/dbcat/{k}.json","w")); print(k, len(rows))
if failed:
    sys.exit('Structure export incomplete: ' + ', '.join(failed))
