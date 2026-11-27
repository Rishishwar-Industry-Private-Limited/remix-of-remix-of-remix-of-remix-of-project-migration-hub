# Generated setup parts (under 1 MB each)
Same current structure as `../update-all-in-one.sql`. Run in order: `part-1-tables.sql`, `part-2-functions.sql`, `part-3-rules.sql`, `part-3-rules-permissions.sql`. Each is its own transaction and preserves existing application rows.
Regenerate: `python3 database/tools/fetch.py`, then `generate.py`, then `split.py` (it refuses to write a part over 1 MB).

The 26 Nov 2026 export already includes the historical changes in `part-4-latest.sql` and `../lovable-cloud-later-changes.sql`. Keep those sources for history; do not replay them after this export, because old function definitions could replace newer ones. Future disconnected changes belong in part 4 until the next live refresh.

For a fresh setup also run `../seed.sql` separately and create the private folders described in `../storage-buckets.json` through the storage tool. Never create managed storage buckets through SQL.
