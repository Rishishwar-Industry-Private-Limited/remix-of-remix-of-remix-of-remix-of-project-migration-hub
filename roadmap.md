# Exam Panel Integration Roadmap

- [x] Apply exam database tables (`exam_question_bank`, `practice_exam_results`) & `proctoring` storage bucket
- [x] Create exam rules, 6-key 3-strike logic, 2-strike face/sound + 5-min penalty, theme config, and bulk parser (`src/lib/exam/rules.ts`)
- [x] Create server functions for candidate exam access (payment-verified gate, 1 Mock + 1 Final), result viewing, proctoring upload, and Admin exam/bulk-question management
- [x] Create `useExamProctoring` hook (auto-capture photos, face interruption photo proof, sound audio recording proof)
- [x] Build Exam Panel UI (`src/components/exam/exam-panel.tsx` & `src/routes/exam.tsx`) with theme chooser, live camera preview + face-positioning guide during exam, and 3-step pre-exam flow
- [x] Connect `/my-application` (`tracker.functions.ts` & `applicant-portal.tsx`) to show 1 Mock Exam, 1 Final Exam (payment-verified only), and saved Exam Results
- [x] Add Admin → Exam section (`src/components/admin/exam-admin.tsx` & `src/routes/admin.tsx`) with single/bulk question add and proctoring proof review
- [x] Resolve exam integration errors and run rule tests (5 passed; preview build OK)
- [ ] Verify payment-gated applicant access, results, and camera/audio flow; live-device testing requires an applicant and camera/microphone

- [ ] Dummy applicant testing: login, payment gate, mock/final, results, warnings, proof storage, and bulk import
- [ ] Physical-device identity verification: face counting does not establish the applicant’s identity
