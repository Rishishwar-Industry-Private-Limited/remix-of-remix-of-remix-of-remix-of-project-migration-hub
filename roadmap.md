# Exam Panel Integration Roadmap

## Education applicant test login — 28 November 2026
- [x] Create one isolated, clearly marked, zero-fee Education test applicant through migration; no real payment, receipt, CRM lead or numbering generated; existing acknowledgement + mobile login reused. Keep this user-requested dummy for their device trial.
- [x] Browser verified wrong mobile rejected, correct login, Class 4 mock/final availability, no receipt and consent-gated mock instructions; zero exam sessions/results created, both attempts remain unused; no browser errors.
- [ ] Build Admin form/field/stage configuration drafts and My Juries panel drafts; jury choices use only active company staff (Sales, HR and other departments). User approved this scope; no Education jury/pitch/evaluation workflow.
- [ ] Verify draft editing and staff filtering with focused tests; database activation and single-primary-admin/sub-admin enforcement deferred at user request.


## Connected database completion — 28 November 2026
- [x] Remove confirmed 28 November ZZTEST submissions, 15 leads, 10 customers, 10 tickets, 17 form identity records, 19 alerts, 15 email and 15 WhatsApp queued messages plus verified dependencies. Full public-table scan now finds zero ZZTEST matches; all non-test rows across 240 public tables and 14 auth users passed transactional fingerprint comparison; counters preserved.
- [x] Verify connected schema: 240 tables, 494 functions; checked exam/Letter Gard/grants/valuation tables have RLS and service access, scholarship trigger/approval guard present, private 50 MiB proof bucket, temporary helper absent. Existing 417 security findings remain for separate review.
- [ ] Signed-in Admin, CRM, HR, Finance and current-database applicant/exam/letter approval flow: blocked because auth-session explicitly cannot mint sessions for this user-managed external database; no substitute account or credential bypass. Signed-out gates verified, not an end-to-end pass.
- [x] Run focused regression tests: 219 passed, 11 isolated-database tests skipped. Browser checked 12 pages (HTTP 200, no page errors); preview build OK. Complete Hindi testing/cleanup report delivered in Files. Earlier form submissions reconciled and removed, not re-submitted this turn.
- [ ] Careers submission: blocked on zero open jobs. External message/Sheet/Drive delivery and provider-side cleanup not verified.

- [x] Next step after this remix: complete applicant-to-admin scholarship approval testing, then physical camera/microphone testing before publishing.

- [x] Track camera/audio interruptions, server-confirmed warning counts, time penalties and successful automatic submissions through built-in analytics (no applicant identity or proof media); browser tracking calls verified with dummy camera/audio signals.
- [x] Verify pre-exam permissions/device checks, blocked access on denial and successful checks before starting; browser flow verified and 3 live-device guard tests pass.

- [x] Auto-select exam category/class/course from the application and enforce matching questions server-side; admin question categorisation.
- [x] Queue editable congratulations letters for final scores >=80%; Admin sets scholarship and approves transactional Letter Gard numbering; applicant approved PDF with QR.
- [x] Dummy-test category isolation, threshold, edit/approval permissions, numbering, applicant letter access and PDF; mock 100% and final 79.5% do not queue letters, final 80% does; duplicate issuance and unsigned approval rejected. Test records absent in this remix. Focused suite: 23 passed.
- [x] Letter QR decodes automatically (scanner library) at full and printed 84px size to the exact /verify link; a physical-phone scan is still worth one manual check before publishing.

- [x] Apply and test confirmed camera/sound warning 4 submission: first warning free, later warnings deduct 3 minutes, gaps 5/3/2 minutes, 15-second free reminders, minimum 8-minute protection; 14 tests pass, live dummy sound + controlled face signals verified, persisted timestamps advanced only on test sessions, both results read back after login.
- [x] Change keyboard auto-submit to warning 4 and verify the live flow (three warnings continue, fourth saves result; 14 rule tests pass).
- [x] Recommend next step after remix: finish warning policy and test camera/mic using a dummy applicant before publishing.

- [x] Apply exam database tables (`exam_question_bank`, `practice_exam_results`) & `proctoring` storage bucket
- [x] Create exam rules, 6-key 3-strike logic, 2-strike face/sound + 5-min penalty, theme config, and bulk parser (`src/lib/exam/rules.ts`)
- [x] Create server functions for candidate exam access (payment-verified gate, 1 Mock + 1 Final), result viewing, proctoring upload, and Admin exam/bulk-question management
- [x] Create `useExamProctoring` hook (auto-capture photos, face interruption photo proof, sound audio recording proof)
- [x] Build Exam Panel UI (`src/components/exam/exam-panel.tsx` & `src/routes/exam.tsx`) with theme chooser, live camera preview + face-positioning guide during exam, and 3-step pre-exam flow
- [x] Connect `/my-application` (`tracker.functions.ts` & `applicant-portal.tsx`) to show 1 Mock Exam, 1 Final Exam (payment-verified only), and saved Exam Results
- [x] Add Admin → Exam section (`src/components/admin/exam-admin.tsx` & `src/routes/admin.tsx`) with single/bulk question add and proctoring proof review
- [x] Resolve exam integration errors and run rule tests (7 passed; preview build OK)
- [x] Verify dummy payment-gated applicant access, saved mock/final results, camera/audio signals, and admin proofs

- [x] Dummy applicant testing: login, payment gate, mock/final, results, key warnings, face and sound penalties, private proof playback, bulk import, mobile layout, manual submission, and ended-session recovery
- [ ] Physical-device identity verification: blocked on a real applicant identity reference and physical camera/microphone validation; current face counting detects extra faces, not replacement by another single person.
