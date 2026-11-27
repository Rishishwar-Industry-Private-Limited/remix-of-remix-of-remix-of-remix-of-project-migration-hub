CREATE TABLE IF NOT EXISTS public.exam_question_bank (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  question_code text NOT NULL UNIQUE,
  category text NOT NULL DEFAULT 'school',
  level text NOT NULL DEFAULT '9-10',
  topic text NOT NULL,
  subject text NOT NULL,
  question_en text NOT NULL,
  question_hi text NOT NULL,
  options_en jsonb NOT NULL,
  options_hi jsonb NOT NULL,
  correct_option integer NOT NULL,
  source text NOT NULL DEFAULT '',
  rationale text NOT NULL DEFAULT '',
  review_status text NOT NULL DEFAULT 'approved',
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT exam_question_bank_correct_option_check CHECK (correct_option >= 0 AND correct_option <= 3),
  CONSTRAINT exam_question_bank_options_check CHECK (
    jsonb_typeof(options_en) = 'array'
    AND jsonb_typeof(options_hi) = 'array'
    AND jsonb_array_length(options_en) = 4
    AND jsonb_array_length(options_hi) = 4
  ),
  CONSTRAINT exam_question_bank_review_status_check CHECK (review_status IN ('draft', 'in_review', 'approved', 'retired'))
);

GRANT ALL ON public.exam_question_bank TO service_role;
ALTER TABLE public.exam_question_bank ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "No direct client access to question bank" ON public.exam_question_bank;
CREATE POLICY "No direct client access to question bank"
ON public.exam_question_bank FOR ALL TO anon, authenticated
USING (false) WITH CHECK (false);

CREATE INDEX IF NOT EXISTS exam_question_bank_review_topic_idx
ON public.exam_question_bank (review_status, topic);

CREATE TABLE IF NOT EXISTS public.practice_exam_results (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  attempt_id uuid NOT NULL UNIQUE,
  candidate_id uuid NOT NULL REFERENCES public.education_support_registrations(id) ON DELETE RESTRICT,
  registration_reference text,
  exam_mode text NOT NULL DEFAULT 'mock',
  paper_code text NOT NULL DEFAULT 'CLASS-9-10-ROES',
  primary_language text NOT NULL,
  secondary_language text NOT NULL,
  total_questions integer NOT NULL,
  correct_answers integer NOT NULL,
  wrong_answers integer NOT NULL,
  unanswered_questions integer NOT NULL,
  penalty_marks numeric(4,2) NOT NULL DEFAULT 0,
  score numeric(6,2) NOT NULL,
  topic_stats jsonb NOT NULL DEFAULT '[]'::jsonb,
  answers jsonb NOT NULL DEFAULT '[]'::jsonb,
  proctoring_evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
  elapsed_seconds integer NOT NULL,
  auto_submitted boolean NOT NULL DEFAULT false,
  submission_reason text NOT NULL DEFAULT '',
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT practice_exam_results_mode_check CHECK (exam_mode IN ('mock', 'final')),
  CONSTRAINT practice_exam_results_languages_check CHECK (primary_language <> secondary_language),
  CONSTRAINT practice_exam_results_counts_check CHECK (
    total_questions > 0 AND total_questions <= 200
    AND correct_answers >= 0 AND wrong_answers >= 0 AND unanswered_questions >= 0
    AND correct_answers + wrong_answers + unanswered_questions = total_questions
  ),
  CONSTRAINT practice_exam_results_elapsed_check CHECK (elapsed_seconds >= 0 AND elapsed_seconds <= 7200),
  CONSTRAINT practice_exam_results_one_per_mode UNIQUE (candidate_id, exam_mode)
);

GRANT ALL ON public.practice_exam_results TO service_role;
ALTER TABLE public.practice_exam_results ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "No direct client access to practice results" ON public.practice_exam_results;
CREATE POLICY "No direct client access to practice results"
ON public.practice_exam_results FOR ALL TO anon, authenticated
USING (false) WITH CHECK (false);

CREATE INDEX IF NOT EXISTS practice_exam_results_candidate_id_idx
ON public.practice_exam_results (candidate_id, created_at DESC);

DROP POLICY IF EXISTS "Proctoring evidence is server only" ON storage.objects;
CREATE POLICY "Proctoring evidence is server only"
ON storage.objects AS RESTRICTIVE FOR ALL TO anon, authenticated
USING (bucket_id <> 'proctoring')
WITH CHECK (bucket_id <> 'proctoring');