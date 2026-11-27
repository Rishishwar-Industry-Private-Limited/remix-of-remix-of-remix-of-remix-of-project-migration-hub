-- 23 Nov 2026: every employee verifies their WhatsApp number with a code before a dashboard opens;
-- daily work reports are then sent to that number. Server-only writes; each person reads only their own row. Safe to run more than once.
BEGIN;
CREATE TABLE IF NOT EXISTS public.staff_whatsapp_verifications (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  phone text NOT NULL,
  verified_at timestamptz,
  code_hash text,
  code_expires_at timestamptz,
  tries integer NOT NULL DEFAULT 0,
  sends_today integer NOT NULL DEFAULT 0,
  sends_day date,
  last_sent_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.staff_whatsapp_verifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_whatsapp_verifications FROM anon, authenticated;
GRANT ALL ON public.staff_whatsapp_verifications TO service_role;
GRANT SELECT (user_id, phone, verified_at) ON public.staff_whatsapp_verifications TO authenticated;
DROP POLICY IF EXISTS "Own WhatsApp check or Admin/HR" ON public.staff_whatsapp_verifications;
CREATE POLICY "Own WhatsApp check or Admin/HR" ON public.staff_whatsapp_verifications FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
COMMIT;
