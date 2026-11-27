-- 23 Nov 2026: a lead is Won only after its payment is verified; a rejected payment moves it to Lost;
-- leads without a payment / transaction ID stay open ("Payment pending"). Safe to run more than once. No rows are deleted.
-- Mirrors src/lib/crm/lead-payment.ts (tested).
BEGIN;

CREATE OR REPLACE FUNCTION public.crm_lead_payment_state(_lead uuid)
 RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE l public.crm_leads; s text[] := '{}';
BEGIN
  SELECT * INTO l FROM public.crm_leads WHERE id = _lead;
  IF NOT FOUND THEN RETURN 'none'; END IF;
  s := s || ARRAY(SELECT CASE status WHEN 'verified' THEN 'verified' WHEN 'rejected' THEN 'rejected' ELSE 'unverified' END FROM public.crm_collections WHERE lead_id = _lead);
  IF l.source = 'education' AND l.source_id IS NOT NULL THEN
    s := s || ARRAY(SELECT CASE e.payment_status WHEN 'paid' THEN 'verified' WHEN 'failed' THEN 'rejected' ELSE 'unverified' END
                    FROM public.education_support_registrations e WHERE e.id = l.source_id AND (e.payment_status IN ('paid','failed') OR coalesce(btrim(e.payment_reference), '') <> ''));
  ELSIF l.source_id IS NOT NULL THEN
    s := s || ARRAY(SELECT CASE p.status WHEN 'paid' THEN 'verified' WHEN 'failed' THEN 'rejected' ELSE 'unverified' END
                    FROM public.programme_payments p WHERE p.application_id = l.source_id AND (p.status IN ('paid','failed') OR coalesce(btrim(p.provider_reference), '') <> ''));
  END IF;
  IF 'verified' = ANY(s) THEN RETURN 'verified'; END IF;
  IF 'unverified' = ANY(s) THEN RETURN 'unverified'; END IF;
  IF 'rejected' = ANY(s) THEN RETURN 'rejected'; END IF;
  RETURN 'none';
END $$;
REVOKE ALL ON FUNCTION public.crm_lead_payment_state(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_lead_payment_state(uuid) TO authenticated, service_role;

-- Block Won without a verified payment (every screen and RPC goes through this).
CREATE OR REPLACE FUNCTION public.crm_lead_won_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.stage = 'won' AND OLD.stage IS DISTINCT FROM 'won' AND public.crm_lead_payment_state(NEW.id) <> 'verified' THEN
    RAISE EXCEPTION 'A lead can be Won only after its payment is verified' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_lead_won_guard ON public.crm_leads;
CREATE TRIGGER crm_lead_won_guard BEFORE UPDATE OF stage ON public.crm_leads FOR EACH ROW EXECUTE FUNCTION public.crm_lead_won_guard();

-- A rejected payment (and nothing else verified or waiting) moves the lead to Lost.
CREATE OR REPLACE FUNCTION public.crm_lead_mark_lost_if_rejected(_lead uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF public.crm_lead_payment_state(_lead) = 'rejected' THEN
    UPDATE public.crm_leads SET stage = 'lost', updated_at = now() WHERE id = _lead AND stage <> 'lost';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.crm_lead_mark_lost_if_rejected(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_lead_mark_lost_if_rejected(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.crm_collection_rejected_lost() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.status = 'rejected' AND OLD.status IS DISTINCT FROM 'rejected' AND NEW.lead_id IS NOT NULL THEN PERFORM public.crm_lead_mark_lost_if_rejected(NEW.lead_id); END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS crm_collection_rejected_lost ON public.crm_collections;
CREATE TRIGGER crm_collection_rejected_lost AFTER UPDATE OF status ON public.crm_collections FOR EACH ROW EXECUTE FUNCTION public.crm_collection_rejected_lost();

CREATE OR REPLACE FUNCTION public.programme_payment_rejected_lost() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE l uuid;
BEGIN
  IF NEW.status = 'failed' AND OLD.status IS DISTINCT FROM 'failed' AND NEW.application_id IS NOT NULL THEN
    FOR l IN SELECT id FROM public.crm_leads WHERE source <> 'education' AND source_id = NEW.application_id LOOP PERFORM public.crm_lead_mark_lost_if_rejected(l); END LOOP;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS programme_payment_rejected_lost ON public.programme_payments;
CREATE TRIGGER programme_payment_rejected_lost AFTER UPDATE OF status ON public.programme_payments FOR EACH ROW EXECUTE FUNCTION public.programme_payment_rejected_lost();

CREATE OR REPLACE FUNCTION public.education_payment_rejected_lost() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE l uuid;
BEGIN
  IF NEW.payment_status = 'failed' AND OLD.payment_status IS DISTINCT FROM 'failed' THEN
    FOR l IN SELECT id FROM public.crm_leads WHERE source = 'education' AND source_id = NEW.id LOOP PERFORM public.crm_lead_mark_lost_if_rejected(l); END LOOP;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS education_payment_rejected_lost ON public.education_support_registrations;
CREATE TRIGGER education_payment_rejected_lost AFTER UPDATE OF payment_status ON public.education_support_registrations FOR EACH ROW EXECUTE FUNCTION public.education_payment_rejected_lost();

-- Existing leads: Won without a verified payment go back to Proposal ("Payment pending"); each change is logged.
-- Existing leads whose only payment was rejected move to Lost. Nothing is deleted.
INSERT INTO public.audit_logs (action, entity, entity_id)
  SELECT 'crm_lead_won_reopened_no_verified_payment', 'crm_leads', l.id FROM public.crm_leads l WHERE l.stage = 'won' AND public.crm_lead_payment_state(l.id) <> 'verified';
UPDATE public.crm_leads l SET stage = 'proposal', updated_at = now() WHERE l.stage = 'won' AND public.crm_lead_payment_state(l.id) <> 'verified';
UPDATE public.crm_leads l SET stage = 'lost', updated_at = now() WHERE l.stage NOT IN ('won','lost') AND public.crm_lead_payment_state(l.id) = 'rejected';

COMMIT;
