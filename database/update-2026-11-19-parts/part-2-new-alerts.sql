-- RILOYD update 19 Nov 2026 · PART 2 of 3 — New-record alerts (bell)
-- Run Part 1, then Part 2, then Part 3 in the SQL Editor (one at a time). Safe to run again; deletes no data.

-- RILOYD · New-record alerts (19 Nov 2026)
-- Every new lead, payment and support ticket puts an alert in the dashboard bell of the people who act on it.
-- (Requests already alert their approvers through _request_dispatch; assigned leads and urgent/high tickets keep their red alerts.)
-- Safe to run more than once. Adds functions and triggers only: no table, column or row is changed or removed.
-- Alerts never block saving: any problem only raises a warning.

BEGIN;

-- Admins → Admin › Payment verification; Accounts / Finance staff → Finance › Payments. Never the person who sent it.
CREATE OR REPLACE FUNCTION public._notify_payment_staff(_title text, _body text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  INSERT INTO public.notifications(user_id, kind, title, body, link)
  SELECT u.id, 'action', left(_title, 160), left(coalesce(_body, ''), 300),
         CASE WHEN public.has_role(u.id, 'admin') THEN '/admin#payment-verification' ELSE '/finance#f-payments' END
  FROM auth.users u
  WHERE u.id IS DISTINCT FROM auth.uid()
    AND (public.has_role(u.id, 'admin')
         OR EXISTS (SELECT 1 FROM public.department_staff d WHERE d.user_id = u.id AND d.active AND d.department IN ('accounts', 'finance')));
END $fn$;
REVOKE ALL ON FUNCTION public._notify_payment_staff(text, text) FROM PUBLIC;
DO $g$ BEGIN
  EXECUTE 'REVOKE ALL ON FUNCTION public._notify_payment_staff(text, text) FROM anon, authenticated';
EXCEPTION WHEN undefined_object THEN NULL; END $g$;

-- 1. New lead without an owner → every admin (a lead with an owner already alerts that owner).
CREATE OR REPLACE FUNCTION public.notify_new_lead()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF NEW.owner_id IS NULL THEN
    INSERT INTO public.notifications(user_id, kind, title, body, link)
    SELECT DISTINCT r.user_id, 'action', 'New lead: ' || left(coalesce(NEW.title, ''), 80),
           'Unassigned · ' || coalesce(NEW.source, 'manual') || '. Assign it to an employee.', '/crm#inbox'
    FROM public.user_roles r WHERE r.role::text = 'admin' AND r.user_id IS DISTINCT FROM auth.uid();
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN RAISE WARNING 'notify_new_lead: %', SQLERRM; RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS crm_lead_new_alert ON public.crm_leads;
CREATE TRIGGER crm_lead_new_alert AFTER INSERT ON public.crm_leads FOR EACH ROW EXECUTE FUNCTION public.notify_new_lead();

-- 2. Payments waiting for a check: sales collections, programme payments and scholarship payment IDs.
CREATE OR REPLACE FUNCTION public.notify_new_collection()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF NEW.status = 'unverified' THEN
    PERFORM public._notify_payment_staff('New collection to verify: ' || coalesce(NEW.code, ''),
      '₹' || to_char(NEW.amount, 'FM99,99,99,99,990.00') || ' · ' || coalesce(NEW.mode, '') || CASE WHEN coalesce(btrim(NEW.reference), '') <> '' THEN ' · ' || NEW.reference ELSE '' END);
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN RAISE WARNING 'notify_new_collection: %', SQLERRM; RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS crm_collection_new_alert ON public.crm_collections;
CREATE TRIGGER crm_collection_new_alert AFTER INSERT ON public.crm_collections FOR EACH ROW EXECUTE FUNCTION public.notify_new_collection();

CREATE OR REPLACE FUNCTION public.notify_new_programme_payment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF coalesce(btrim(NEW.provider_reference), '') <> ''
     AND (TG_OP = 'INSERT' OR coalesce(btrim(OLD.provider_reference), '') = '') THEN
    PERFORM public._notify_payment_staff('New payment: ' || coalesce(nullif(NEW.programme, ''), 'Programme'),
      coalesce(NEW.payer_name, '') || ' · ₹' || to_char(coalesce(NEW.amount_paise, 0) / 100.0, 'FM99,99,99,99,990.00') || ' · ' || NEW.provider_reference);
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN RAISE WARNING 'notify_new_programme_payment: %', SQLERRM; RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS programme_payment_new_alert ON public.programme_payments;
CREATE TRIGGER programme_payment_new_alert AFTER INSERT OR UPDATE OF provider_reference ON public.programme_payments FOR EACH ROW EXECUTE FUNCTION public.notify_new_programme_payment();

CREATE OR REPLACE FUNCTION public.notify_new_edu_payment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF coalesce(btrim(NEW.payment_reference), '') <> ''
     AND (TG_OP = 'INSERT' OR coalesce(btrim(OLD.payment_reference), '') = '') THEN
    PERFORM public._notify_payment_staff('New scholarship payment ID', coalesce(NEW.student_name, '') || ' · ' || NEW.payment_reference);
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN RAISE WARNING 'notify_new_edu_payment: %', SQLERRM; RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS edu_payment_new_alert ON public.education_support_registrations;
CREATE TRIGGER edu_payment_new_alert AFTER INSERT OR UPDATE OF payment_reference ON public.education_support_registrations FOR EACH ROW EXECUTE FUNCTION public.notify_new_edu_payment();

-- 3. New support ticket (normal / low; urgent and high already get the red alert):
--    its owner if assigned, otherwise every active Support staff member.
CREATE OR REPLACE FUNCTION public.notify_new_ticket()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE _title text;
BEGIN
  IF NEW.priority IN ('urgent', 'high') OR NEW.status IN ('resolved', 'closed') THEN RETURN NEW; END IF;
  _title := 'New ticket ' || coalesce(NEW.ticket_code, '') || ': ' || left(coalesce(NEW.subject, ''), 80);
  IF NEW.assigned_to IS NOT NULL THEN
    IF NEW.assigned_to IS DISTINCT FROM auth.uid() THEN
      INSERT INTO public.notifications(user_id, kind, title, body, link)
      VALUES (NEW.assigned_to, 'action', _title, 'From ' || coalesce(NEW.full_name, 'a customer') || '.', '/support-desk');
    END IF;
  ELSE
    INSERT INTO public.notifications(user_id, kind, title, body, link)
    SELECT DISTINCT ds.user_id, 'action', _title, 'From ' || coalesce(NEW.full_name, 'a customer') || '. No one is assigned yet.', '/support-desk'
    FROM public.department_staff ds
    WHERE ds.department = 'support' AND ds.active AND ds.user_id IS DISTINCT FROM auth.uid();
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN RAISE WARNING 'notify_new_ticket: %', SQLERRM; RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS c_ticket_new_alert ON public.customer_tickets;
CREATE TRIGGER c_ticket_new_alert AFTER INSERT ON public.customer_tickets FOR EACH ROW EXECUTE FUNCTION public.notify_new_ticket();

-- 4. New CRM support ticket raised for an employee by someone else → that employee.
CREATE OR REPLACE FUNCTION public.notify_new_crm_ticket()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF NEW.owner_id IS DISTINCT FROM auth.uid() THEN
    INSERT INTO public.notifications(user_id, kind, title, body, link)
    VALUES (NEW.owner_id, 'action', 'New ticket ' || coalesce(NEW.ticket_code, '') || ': ' || left(coalesce(NEW.subject, ''), 80),
            'Priority: ' || coalesce(NEW.priority, 'normal') || '.', '/crm#support');
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN RAISE WARNING 'notify_new_crm_ticket: %', SQLERRM; RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS crm_ticket_new_alert ON public.crm_tickets;
CREATE TRIGGER crm_ticket_new_alert AFTER INSERT ON public.crm_tickets FOR EACH ROW EXECUTE FUNCTION public.notify_new_crm_ticket();

-- Trigger-only functions: nobody may call them directly through the website API.
DO $r$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY['notify_new_lead','notify_new_collection','notify_new_programme_payment','notify_new_edu_payment','notify_new_ticket','notify_new_crm_ticket'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%I() FROM PUBLIC', f);
    BEGIN EXECUTE format('REVOKE ALL ON FUNCTION public.%I() FROM anon, authenticated', f); EXCEPTION WHEN undefined_object THEN NULL; END;
  END LOOP;
END $r$;

COMMIT;
