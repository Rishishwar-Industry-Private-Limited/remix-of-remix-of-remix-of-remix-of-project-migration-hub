<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Database history
- Migrations 0005–0006 loaded the full RILOYD schema (from `database/lovable-cloud-fresh-setup.sql` plus the 26–27 Nov Letter Gard updates and rebuilt missing modules) via one-time staged objects that no longer exist; they are not replayable. Why: the 2 MB schema could not be submitted inline. Rebuild a fresh database from `database/` SQL files, not by replaying drizzle history.
- Migrations 0000–0004 are intentionally commented out; their SQL was re-applied after the schema in 0005. Why: they depend on tables the schema creates.

## Exam boundaries
- Keep question answer keys and applicant-token helpers server-only; authorize every exam operation against the candidate and payment status because browser guards are not security boundaries.
- Persist exam papers, deadlines, autosaved answers, atomic warnings, and private evidence separately; recover ended sessions from autosaved answers so refresh or upload timing cannot reset penalties or lose proof. Face counts and microphone levels are signals, not identity verification or proof of cheating.
- Evaluate warning spacing and minimum-duration protection using persisted server timestamps; repeat reminders must not increment penalty counters because browser refresh and repeated detections must not accelerate escalation.
- Resolve exam category and level from the signed applicant's registration server-side; only matching approved question banks may supply papers, with bundled fallback confined to its existing school levels, so applicants cannot select another class.
- Queue qualifying final-result letters with an idempotent database trigger and issue through the existing Letter Gard admin approval RPC; scholarship edits stay admin-only and applicant reads expose only released approved documents, so recovery, numbering, signatures and QR verification share the same authority.
- Exam analytics emit only non-personal source/reason categories and server-confirmed counters after successful operations through the injected event tracker; proof media, identifiers and free-text reasons never enter analytics.
- Preflight and exam start share the tested live-device guard in `lib/exam/device-check.ts`, requiring enabled camera and microphone tracks, so stale permission checks cannot start an exam with disconnected devices.
- Education device-trial applicants reuse the existing signed candidate-token login and exam rules, with isolated labelled zero-fee seed records and no runtime demo bypass, so real applicants still require verified payment and test receipts cannot imply money received.
