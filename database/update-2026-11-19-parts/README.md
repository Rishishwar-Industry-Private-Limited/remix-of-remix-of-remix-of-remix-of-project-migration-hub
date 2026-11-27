# 19 Nov 2026 update — 5 parts

Run in the SQL Editor, one at a time, in this order. Each part is its own transaction and deletes no data.

1. `part-1-payments-won-leads.sql` — Admin verify/reject rules, verified form payments → collection, auto-Won, lead assign history, admin lead delete function.
2. `part-2-new-alerts.sql` — bell alerts for new leads, payments and tickets.
3. `part-3-leaderboard.sql` — BDM/ASM/SM/SSM leaderboard (own role + own team only).
4. `part-4-unassigned-payments.sql` — verified payments on leads with no employee yet, counted in Admin's company total.
5. `part-5-sales-volunteers.sql` — BDE, BDM, ASM, SM and SSM always see My Volunteers, so they can create volunteers.

Do not run `update-all-in-one.sql` or `database/parts/` again after these: they are older and would replace newer rules.
