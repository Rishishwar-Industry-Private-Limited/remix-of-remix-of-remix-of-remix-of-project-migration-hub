- `schema.sql` + `seed.sql` are a snapshot export of the live structure (no personal data) for importing into another Postgres project; regenerate them after schema changes so the export does not go stale.
- `schema.sql` must end with explicit table/sequence GRANTs (service_role all, authenticated CRUD, anon only for tables with anon policies) and `reset.sql` must stay a clean-slate companion, because new Supabase projects grant nothing by default and forms fail with 42501 otherwise.

- `update-all-in-one.sql` is generated from the live structure by `tools/fetch.py` then `tools/generate.py` (never hand-edited) and must stay additive: no table/column drops or row changes, risky constraints wrapped so old data only warns; regenerate it after every schema change.
- Schema changes made while no database is connected go into hand-written idempotent `parts/part-4-latest.sql` (plus `lovable-cloud-later-changes.sql`), because `update-all-in-one.sql` and parts 1–3 can only be regenerated from a live database.
<!-- AGENT-MEMORY:BEGIN -->
- A fresh remix arrives with tables but no logins or settings: re-apply `restore-starter.sql` (idempotent, one transaction via the data tool, not migrations), because the app's approval routes, fees and funding jury stages live in rows, not schema. The project ships no test or demo logins; never add a file with shared passwords.
<!-- AGENT-MEMORY:END -->
