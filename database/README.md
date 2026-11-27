# SQL setup and update files

Refreshed from the exported live structure on **26 Nov 2026**: **227 public tables, 462 application functions**, current columns, constraints, indexes, access policies, triggers and permissions. No customer records, accounts, passwords, encryption keys or integration credentials are exported.

## Existing database: preserve data

Run `update-all-in-one.sql`, or the four generated files in `parts/` in the order below. They add missing structure and replace current functions/policies/triggers. They do not drop tables or columns or write application rows. Constraints that conflict with older data warn instead of deleting or changing that data.

1. `parts/part-1-tables.sql`
2. `parts/part-2-functions.sql`
3. `parts/part-3-rules.sql`
4. `parts/part-3-rules-permissions.sql`

`complete-setup-existing-database.sql` is a generated compatibility entry point containing the same update, not an older incomplete setup.

**Never run `reset.sql` on a database whose records you need to keep.** Starter settings are now separate from structure updates; use `seed.sql` only when a fresh copy needs the standard settings.

## Fresh setup

- `schema.sql`: complete current structure without personal records. Includes RLS and explicit table, sequence, column and function permissions. Final permissions prevent the missing-GRANT form failures that affected older imports.
- `seed.sql`: standard acknowledgement counters, request approval routes, fees, shifts, letter templates, programme settings, funding jury stages and services. Idempotent inserts preserve existing values. Run separately as owner, in its included transaction; never as a schema migration.
- `reset.sql`: destructive clean-slate companion for disposable databases only. Clears public structure and historical migration history; does not delete login accounts or uploaded files. Re-run `schema.sql` and `seed.sql` afterward.
- `lovable-cloud-fresh-setup.sql`: schema-only bootstrap for one Lovable Cloud migration transaction. Extensions and storage are provisioned separately. It turns skipped-structure warnings into errors instead of silently omitting modules. Do not reapply it to the current live database just to refresh source files.

## Private storage

`storage-buckets.json` lists the 17 existing private folders and their upload limits/MIME types. Create missing folders through the storage tool, not SQL. Files remain private and use signed links; the SQL files include the current file-access policies, but no bucket inserts or uploaded files.

## Permissions and accounts

All current public tables enable RLS. Server permissions remain server-only; signed-in table grants still require the caller's applicable RLS policy. Anonymous table grants are restricted to tables with anonymous/public policies, and anonymous sequence access is not exported. Function and column permissions come from the live structure.

No shared test/demo login or automatic admin assignment is included. Existing account access and signup approval flows remain unchanged. External payment/email/social credentials, encryption keys and scheduled HTTP jobs are not contained in these files and must remain configured separately.

## Historical sources

Dated `update-*.sql`, `rebuild/`, `parts/part-4-latest.sql` and `lovable-cloud-later-changes.sql` are historical sources already folded into the current live export. Do not replay old definitions after the refreshed setup: they can overwrite newer function behavior. They are retained rather than deleted.

## Regenerate and validate

```sh
python3 database/tools/fetch.py
python3 database/tools/generate.py
python3 database/tools/split.py
python3 database/tools/validate.py
```

The fetch step reads only structure and fails if an export query fails. The generator creates every current setup companion from the same exported catalog. The validator creates a disposable local PostgreSQL cluster with minimal managed-schema stubs, never connects to the live database, and checks fresh setup, repeated seeds/updates, counts, RLS/permissions, data preservation, reset/rebuild and the Cloud bootstrap. This is SQL execution validation, not a full test of hosted auth, storage or integrations.

Structure exports containing redaction placeholders are rejected before generation: placeholders are not valid SQL definitions. Validation also executes the shared Education Support reservation and duplicate check on the disposable database. On externally connected databases where the CLI catalog reader is unavailable, obtain the same structure-only catalog with the database read tool; do not replay old or redacted exports.