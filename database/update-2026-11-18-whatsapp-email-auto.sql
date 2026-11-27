-- RILOYD: automatic WhatsApp + email welcome on every new registration (run once in your own Supabase SQL editor, after schema.sql).
-- Safe to run again. Lovable Cloud already has these.

-- ---------- WhatsApp ----------
CREATE TABLE IF NOT EXISTS public.whatsapp_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL UNIQUE,
  customer_id uuid,
  source text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  full_name text NOT NULL DEFAULT '',
  reference text NOT NULL DEFAULT '',
  kind text NOT NULL DEFAULT 'welcome',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','sent','delivered','read','failed','manual','skipped')),
  provider text,
  provider_message_id text UNIQUE,
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  error text,
  status_times jsonb NOT NULL DEFAULT '{}'::jsonb,
  sent_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS whatsapp_outbox_pending_idx ON public.whatsapp_outbox (next_attempt_at) WHERE status = 'pending';
CREATE TABLE IF NOT EXISTS public.whatsapp_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_id text NOT NULL UNIQUE,
  event text NOT NULL,
  payload jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  processing_error text,
  attempts integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS whatsapp_webhook_events_open_idx ON public.whatsapp_webhook_events (received_at) WHERE processed_at IS NULL;
GRANT SELECT ON public.whatsapp_outbox, public.whatsapp_webhook_events TO authenticated;
GRANT ALL ON public.whatsapp_outbox, public.whatsapp_webhook_events TO service_role;
ALTER TABLE public.whatsapp_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_webhook_events ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.whatsapp_can_see_lead(_lead uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT public.has_role(auth.uid(), 'admin') OR EXISTS (
    SELECT 1 FROM public.crm_leads l
    LEFT JOIN public.crm_memberships m ON m.user_id = l.owner_id AND m.active
    WHERE l.id = _lead AND (l.owner_id = auth.uid() OR m.manager_id = auth.uid()))
$function$;
DROP POLICY IF EXISTS "Admin, lead owner and their manager read WhatsApp messages" ON public.whatsapp_outbox;
CREATE POLICY "Admin, lead owner and their manager read WhatsApp messages" ON public.whatsapp_outbox FOR SELECT TO authenticated USING (public.whatsapp_can_see_lead(lead_id));
DROP POLICY IF EXISTS "Admin reads WhatsApp receipts" ON public.whatsapp_webhook_events;
CREATE POLICY "Admin reads WhatsApp receipts" ON public.whatsapp_webhook_events FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.whatsapp_mark_manual(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _lead uuid;
BEGIN
  SELECT lead_id INTO _lead FROM public.whatsapp_outbox WHERE id = _id;
  IF _lead IS NULL OR NOT public.whatsapp_can_see_lead(_lead) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  UPDATE public.whatsapp_outbox SET status = 'manual', sent_by = auth.uid(), updated_at = now(),
    status_times = status_times || jsonb_build_object('manual', now())
  WHERE id = _id AND status IN ('pending','failed','skipped');
END $function$;
REVOKE EXECUTE ON FUNCTION public.whatsapp_mark_manual(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.whatsapp_mark_manual(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.whatsapp_queue_welcome() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _c record; _ref text := '';
BEGIN
  BEGIN
    IF NEW.source NOT IN ('enquiry','registration','education','foundation','young_innovators','programme','meta_ads') THEN RETURN NEW; END IF;
    SELECT full_name, phone, coalesce(acknowledgement, '') AS ack INTO _c FROM public.crm_customers WHERE id = NEW.customer_id;
    IF NEW.source_id IS NOT NULL THEN
      IF NEW.source = 'enquiry' THEN SELECT ack_number INTO _ref FROM public.contact_submissions WHERE id = NEW.source_id;
      ELSIF NEW.source = 'education' THEN SELECT ack_number INTO _ref FROM public.education_support_registrations WHERE id = NEW.source_id;
      ELSIF NEW.source = 'foundation' THEN SELECT ack_number INTO _ref FROM public.foundation_submissions WHERE id = NEW.source_id;
      ELSIF NEW.source = 'registration' THEN SELECT application_code INTO _ref FROM public.registration_applications WHERE id = NEW.source_id;
      ELSIF NEW.source = 'young_innovators' THEN SELECT application_code INTO _ref FROM public.young_innovators_registrations WHERE id = NEW.source_id;
      ELSIF NEW.source = 'programme' THEN SELECT application_code INTO _ref FROM public.programme_applications WHERE id = NEW.source_id;
      END IF;
    END IF;
    INSERT INTO public.whatsapp_outbox (lead_id, customer_id, source, phone, full_name, reference, status)
    VALUES (NEW.id, NEW.customer_id, NEW.source, coalesce(_c.phone, ''), coalesce(_c.full_name, ''),
      left(coalesce(nullif(_ref, ''), _c.ack, ''), 60),
      CASE WHEN length(regexp_replace(coalesce(_c.phone, ''), '\D', '', 'g')) >= 10 THEN 'pending' ELSE 'skipped' END)
    ON CONFLICT (lead_id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'WhatsApp welcome not queued for lead %: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END $function$;
REVOKE EXECUTE ON FUNCTION public.whatsapp_queue_welcome() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS whatsapp_welcome ON public.crm_leads;
CREATE TRIGGER whatsapp_welcome AFTER INSERT ON public.crm_leads FOR EACH ROW EXECUTE FUNCTION public.whatsapp_queue_welcome();

-- ---------- Email (Zoho Mail) ----------
CREATE TABLE IF NOT EXISTS public.email_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL UNIQUE,
  customer_id uuid,
  source text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  full_name text NOT NULL DEFAULT '',
  reference text NOT NULL DEFAULT '',
  kind text NOT NULL DEFAULT 'welcome',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed','manual','skipped')),
  provider text,
  provider_message_id text,
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  error text,
  status_times jsonb NOT NULL DEFAULT '{}'::jsonb,
  sent_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS email_outbox_pending_idx ON public.email_outbox (next_attempt_at) WHERE status = 'pending';
GRANT SELECT ON public.email_outbox TO authenticated;
GRANT ALL ON public.email_outbox TO service_role;
ALTER TABLE public.email_outbox ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin, lead owner and their manager read welcome emails" ON public.email_outbox;
CREATE POLICY "Admin, lead owner and their manager read welcome emails" ON public.email_outbox FOR SELECT TO authenticated USING (public.whatsapp_can_see_lead(lead_id));

CREATE TABLE IF NOT EXISTS public.email_sent_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sent_by uuid NOT NULL,
  to_email text NOT NULL,
  subject text NOT NULL DEFAULT '',
  template text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','failed')),
  provider_message_id text,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS email_sent_log_user_idx ON public.email_sent_log (sent_by, created_at DESC);
GRANT SELECT ON public.email_sent_log TO authenticated;
GRANT ALL ON public.email_sent_log TO service_role;
ALTER TABLE public.email_sent_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Senders read their own emails, admin reads all" ON public.email_sent_log;
CREATE POLICY "Senders read their own emails, admin reads all" ON public.email_sent_log FOR SELECT TO authenticated USING (sent_by = auth.uid() OR public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.email_queue_welcome() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c record; _ref text := '';
BEGIN
  BEGIN
    IF NEW.source NOT IN ('enquiry','registration','education','foundation','young_innovators','programme','meta_ads') THEN RETURN NEW; END IF;
    SELECT full_name, email, coalesce(acknowledgement, '') AS ack INTO _c FROM public.crm_customers WHERE id = NEW.customer_id;
    IF NEW.source_id IS NOT NULL THEN
      IF NEW.source = 'enquiry' THEN SELECT ack_number INTO _ref FROM public.contact_submissions WHERE id = NEW.source_id;
      ELSIF NEW.source = 'education' THEN SELECT ack_number INTO _ref FROM public.education_support_registrations WHERE id = NEW.source_id;
      ELSIF NEW.source = 'foundation' THEN SELECT ack_number INTO _ref FROM public.foundation_submissions WHERE id = NEW.source_id;
      ELSIF NEW.source = 'registration' THEN SELECT application_code INTO _ref FROM public.registration_applications WHERE id = NEW.source_id;
      ELSIF NEW.source = 'young_innovators' THEN SELECT application_code INTO _ref FROM public.young_innovators_registrations WHERE id = NEW.source_id;
      ELSIF NEW.source = 'programme' THEN SELECT application_code INTO _ref FROM public.programme_applications WHERE id = NEW.source_id;
      END IF;
    END IF;
    INSERT INTO public.email_outbox (lead_id, customer_id, source, email, full_name, reference, status)
    VALUES (NEW.id, NEW.customer_id, NEW.source, lower(trim(coalesce(_c.email, ''))), coalesce(_c.full_name, ''),
      left(coalesce(nullif(_ref, ''), _c.ack, ''), 60),
      CASE WHEN coalesce(_c.email, '') ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' THEN 'pending' ELSE 'skipped' END)
    ON CONFLICT (lead_id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Welcome email not queued for lead %: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.email_queue_welcome() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS email_welcome ON public.crm_leads;
CREATE TRIGGER email_welcome AFTER INSERT ON public.crm_leads FOR EACH ROW EXECUTE FUNCTION public.email_queue_welcome();

CREATE OR REPLACE FUNCTION public.email_mark_manual(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _lead uuid;
BEGIN
  SELECT lead_id INTO _lead FROM public.email_outbox WHERE id = _id;
  IF _lead IS NULL OR NOT public.whatsapp_can_see_lead(_lead) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  UPDATE public.email_outbox SET status = 'manual', sent_by = auth.uid(), updated_at = now(),
    status_times = status_times || jsonb_build_object('manual', now())
  WHERE id = _id AND status IN ('pending','failed');
END $$;
REVOKE EXECUTE ON FUNCTION public.email_mark_manual(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.email_mark_manual(uuid) TO authenticated;