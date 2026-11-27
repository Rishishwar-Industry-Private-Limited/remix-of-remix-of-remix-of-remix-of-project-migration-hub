-- 23 Nov 2026: Zoho Checkout / Billing payment notifications. The webhook stores each payment;
-- paid forms then fill the transaction ID and bank reference (UTR) from it instead of the payer typing them.
-- Server-only table (no browser access). Safe to run more than once.
BEGIN;
CREATE TABLE IF NOT EXISTS public.zoho_payment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id text NOT NULL UNIQUE,
  reference text NOT NULL DEFAULT '',
  utr text NOT NULL DEFAULT '',
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  payer_name text NOT NULL DEFAULT '',
  paid_at text NOT NULL DEFAULT '',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  received_at timestamptz NOT NULL DEFAULT now(),
  claimed_at timestamptz,
  claimed_for text
);
CREATE INDEX IF NOT EXISTS zoho_payment_events_email_idx ON public.zoho_payment_events (email, received_at DESC) WHERE claimed_at IS NULL;
CREATE INDEX IF NOT EXISTS zoho_payment_events_phone_idx ON public.zoho_payment_events (phone, received_at DESC) WHERE claimed_at IS NULL;
ALTER TABLE public.zoho_payment_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.zoho_payment_events FROM anon, authenticated;
GRANT ALL ON public.zoho_payment_events TO service_role;
DROP POLICY IF EXISTS "Admins read Zoho payments" ON public.zoho_payment_events;
CREATE POLICY "Admins read Zoho payments" ON public.zoho_payment_events FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
GRANT SELECT ON public.zoho_payment_events TO authenticated;
COMMIT;
