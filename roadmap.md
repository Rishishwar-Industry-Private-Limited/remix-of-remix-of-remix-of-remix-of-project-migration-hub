# Exam Panel Integration Roadmap

## Connected database completion — 28 November 2026
- [ ] Inventory and remove only confirmed leftover test submissions and their dependent queues; preserve existing records and numbering counters.
- [ ] Verify connected database setup and record any outstanding configuration or permission issues.
- [ ] Test signed-in Admin, CRM, HR and exam management with authorized access; clean up any new test records.
- [ ] Run focused regression tests and deliver a complete testing/cleanup report with explicit limitations.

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
