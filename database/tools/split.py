# Splits update-all-in-one.sql into database/parts/ (Supabase SQL Editor 1 MB limit).
# Run after generate.py: python3 database/tools/split.py
import re
src = open("/dev-server/database/update-all-in-one.sql").read().split("\n")
def at(prefix): return next(i for i, l in enumerate(src) if l.startswith(prefix))
s5, s7, s12 = at("-- ===== 5) "), at("-- ===== 7) "), at("-- ===== 12) ")
p1 = ["-- PART 1 (Tables). Run this first, then part-2, part-3-rules and part-3-rules-permissions."] + src[:s5] + ["COMMIT;", ""]
p2 = ["-- PART 2 (Functions). Run after part-1.", "BEGIN;", "SET LOCAL check_function_bodies = off;", "SET LOCAL client_min_messages = warning;"] + src[s5:s7] + ["COMMIT;", ""]
p3 = ["-- PART 3 (Keys, indexes, rules and triggers). Run after part-2, then run part-3-rules-permissions.", "BEGIN;", "SET LOCAL check_function_bodies = off;", "SET LOCAL client_min_messages = warning;"] + src[s7:s12] + ["COMMIT;", ""]
p3_permissions = ["-- PART 3B (Permissions and optional reminder). Run after part-3-rules. Buckets/settings are separate companions; archived part-4 changes are already included.", "BEGIN;", "SET LOCAL check_function_bodies = off;", "SET LOCAL client_min_messages = warning;"] + src[s12:]
for name, body in (("part-1-tables", p1), ("part-2-functions", p2), ("part-3-rules", p3), ("part-3-rules-permissions", p3_permissions)):
    text = "\n".join(body)
    assert len(text.encode()) < 1_000_000, f"{name} is over 1 MB"
    open(f"/dev-server/database/parts/{name}.sql", "w").write(text)
    print(name, len(text.encode()))
