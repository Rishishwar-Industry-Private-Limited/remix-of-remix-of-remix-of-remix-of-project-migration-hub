-- RILOYD update 19 Nov 2026 · PART 1 of 3 — payments, auto-Won, lead assign/delete
-- Run Part 1, then Part 2, then Part 3 in the SQL Editor (one at a time). Safe to run again; deletes no data.

-- RILOYD update 19 Nov 2026: admin lead delete, assign history, admin collection verify, form payments -> collection + Won.
-- Safe to run more than once. Never deletes or resets existing data.
-- The last step catches up existing data once: verified form payments become verified collections for the lead's
-- employee, and leads with a verified payment and a complete form move to Won.
BEGIN;

-- Admin-only lead delete (called by the server after it checks the caller is an admin). Logged; collections are kept.
DROP FUNCTION IF EXISTS public.crm_admin_delete_lead(uuid, text);
CREATE OR REPLACE FUNCTION public.crm_admin_delete_lead(_lead uuid, _actor uuid, _reason text DEFAULT '')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE l public.crm_leads;
BEGIN
  IF _actor IS NULL OR NOT public.has_role(_actor, 'admin') THEN
    RAISE EXCEPTION 'Only an admin can delete leads' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO l FROM public.crm_leads WHERE id = _lead FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lead not found'; END IF;
  INSERT INTO public.audit_logs(actor_id, action, entity, entity_id, details)
  VALUES (_actor, 'crm_lead_deleted', 'crm_leads', _lead::text,
          jsonb_build_object('lead', to_jsonb(l), 'reason', left(coalesce(trim(_reason), ''), 500)));
  UPDATE public.crm_collections SET lead_id = NULL WHERE lead_id = _lead;
  DELETE FROM public.crm_leads WHERE id = _lead;
END $function$;
REVOKE ALL ON FUNCTION public.crm_admin_delete_lead(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_admin_delete_lead(uuid, uuid, text) TO service_role;

-- Single-lead assign also writes the reassignment history.
CREATE OR REPLACE FUNCTION public.crm_assign_lead(_lead uuid, _owner uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _role text := public.crm_role(); _current uuid; _customer uuid;
BEGIN
  IF _role IS NULL OR NOT public.crm_is_manager_role(_role) THEN RAISE EXCEPTION 'Only an admin or a manager can reassign leads' USING ERRCODE = '42501'; END IF;
  SELECT owner_id, customer_id INTO _current, _customer FROM public.crm_leads WHERE id = _lead FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lead not found'; END IF;
  IF _role <> 'admin' AND (NOT public.crm_can_access(_current) OR _owner IS NULL OR NOT public.crm_can_access(_owner)) THEN
    RAISE EXCEPTION 'Lead and employee must be in your team' USING ERRCODE = '42501';
  END IF;
  IF _owner IS NOT NULL AND NOT public.has_role(_owner, 'admin') AND NOT EXISTS (SELECT 1 FROM public.crm_memberships WHERE user_id = _owner AND active) THEN
    RAISE EXCEPTION 'Employee is not active';
  END IF;
  IF _current IS DISTINCT FROM _owner THEN
    INSERT INTO public.crm_lead_assignments(lead_id, from_owner, to_owner, changed_by, reason)
    VALUES (_lead, _current, _owner, auth.uid(), CASE WHEN _current IS NULL THEN 'Unassigned lead assigned' ELSE 'Assigned from CRM' END);
  END IF;
  UPDATE public.crm_leads SET owner_id = _owner, updated_at = now() WHERE id = _lead;
  UPDATE public.crm_customers SET owner_id = _owner WHERE id = _customer AND (owner_id IS NULL OR owner_id IS NOT DISTINCT FROM _current);
END $function$;

-- Admin may verify/reject a sales collection Admin recorded; Admin needs no rejection reason.
CREATE OR REPLACE FUNCTION public._payment_apply(_source text, _id uuid, _approve boolean, _note text, _method text, _import uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE c public.crm_collections; v_txn text;
BEGIN
  IF _source = 'programme' THEN
    UPDATE public.programme_payments SET status = CASE WHEN _approve THEN 'paid' ELSE 'failed' END, paid_at = CASE WHEN _approve THEN now() ELSE NULL END
      WHERE id = _id AND status NOT IN ('paid','failed') RETURNING provider_reference INTO v_txn;
  ELSIF _source = 'education' THEN
    UPDATE public.education_support_registrations SET payment_status = CASE WHEN _approve THEN 'paid' ELSE 'failed' END
      WHERE id = _id AND payment_status NOT IN ('paid','failed') RETURNING payment_reference INTO v_txn;
  ELSIF _source = 'crm' THEN
    SELECT * INTO c FROM public.crm_collections WHERE id = _id FOR UPDATE;
    IF NOT FOUND OR c.status <> 'unverified' THEN RETURN 'skipped'; END IF;
    IF _method <> 'auto' AND NOT public.fin_access() THEN RETURN 'needs_accounts'; END IF;
    IF _method = 'auto' OR (auth.uid() IN (c.owner_id, c.recorded_by) AND NOT public.has_role(auth.uid(), 'admin')) THEN RETURN 'own_collection'; END IF;
    UPDATE public.crm_collections SET status = CASE WHEN _approve THEN 'verified' ELSE 'rejected' END, verified_by = auth.uid(), verified_at = now(), verify_note = coalesce(_note, '')
      WHERE id = _id;
    v_txn := c.reference;
  ELSE
    RAISE EXCEPTION 'Unknown payment source';
  END IF;
  IF v_txn IS NULL THEN RETURN 'skipped'; END IF;
  INSERT INTO public.payment_verification_log (source, record_id, txn_id, action, method, note, import_id)
  VALUES (_source, _id, public.payment_txn_norm(v_txn), CASE WHEN _approve THEN 'verified' ELSE 'rejected' END, _method, coalesce(_note, ''), _import);
  RETURN CASE WHEN _approve THEN 'verified' ELSE 'rejected' END;
END $function$;

CREATE OR REPLACE FUNCTION public.payment_mark(_source text, _id uuid, _approve boolean, _note text DEFAULT ''::text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v record; n integer; r text; note text := btrim(coalesce(_note, '')); is_admin boolean := public.has_role(auth.uid(), 'admin');
BEGIN
  IF NOT public.payment_staff() THEN RAISE EXCEPTION 'Admin, Accounts or Support access required'; END IF;
  IF _approve IS NULL THEN RAISE EXCEPTION 'Choose verify or reject'; END IF;
  IF NOT _approve AND note = '' AND NOT is_admin THEN RAISE EXCEPTION 'Write why the payment is rejected'; END IF;
  SELECT * INTO v FROM (SELECT * FROM public.payment_txn_entries() e WHERE e.source = _source AND e.record_id = _id) x;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found'; END IF;
  IF v.state <> 'unverified' THEN RAISE EXCEPTION 'This payment is already %', v.state; END IF;
  SELECT count(*) INTO n FROM public.payment_txn_entries_for(v.txn_norm) e WHERE e.state <> 'rejected';
  IF _approve AND n > 1 THEN
    IF NOT public.fin_access() THEN RAISE EXCEPTION 'Suspect: this transaction ID is on % entries. Only Admin or Accounts can verify it.', n; END IF;
    IF note = '' THEN RAISE EXCEPTION 'Suspect: this transaction ID is on % entries. Write a note saying why this one is genuine.', n; END IF;
  END IF;
  r := public._payment_apply(_source, _id, _approve, note, 'manual', NULL);
  IF r = 'own_collection' THEN RAISE EXCEPTION 'A different person must verify a sales collection'; END IF;
  IF r = 'needs_accounts' THEN RAISE EXCEPTION 'Sales collections are verified by Accounts or Admin'; END IF;
  IF r = 'skipped' THEN RAISE EXCEPTION 'This payment was already decided'; END IF;
  RETURN r;
END $function$;

CREATE OR REPLACE FUNCTION public.crm_verify_collection(_id uuid, _approve boolean, _note text DEFAULT ''::text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE c public.crm_collections; v_status text; is_admin boolean := public.has_role(auth.uid(), 'admin');
BEGIN
 IF auth.uid() IS NULL OR NOT public.fin_access() THEN RAISE EXCEPTION 'Accounts or Finance access required'; END IF;
 SELECT * INTO c FROM public.crm_collections WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR c.status<>'unverified' THEN RAISE EXCEPTION 'Collection must be unverified'; END IF;
 IF auth.uid() IN (c.owner_id,c.recorded_by) AND NOT is_admin THEN RAISE EXCEPTION 'A different person must verify'; END IF;
 IF _approve IS NULL OR (NOT _approve AND nullif(trim(_note),'') IS NULL AND NOT is_admin) THEN RAISE EXCEPTION 'Decision and rejection reason required'; END IF;
 v_status:=CASE WHEN _approve THEN 'verified' ELSE 'rejected' END;
 UPDATE public.crm_collections SET status=v_status,verified_by=auth.uid(),verified_at=now(),verify_note=coalesce(_note,'') WHERE id=_id;
 RETURN v_status;
END $function$;

-- Verified form payments count as sales collection for the lead's employee (one row per form payment).
ALTER TABLE public.crm_collections ADD COLUMN IF NOT EXISTS form_source text;
ALTER TABLE public.crm_collections ADD COLUMN IF NOT EXISTS form_record_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS crm_collections_form_payment_uq ON public.crm_collections (form_source, form_record_id) WHERE form_record_id IS NOT NULL;

-- Auto rows mirror a payment already listed in the verification centre, so they are not listed twice there.
CREATE OR REPLACE FUNCTION public.payment_txn_entries()
RETURNS TABLE(source text, record_id uuid, txn_norm text, txn_raw text, ref_code text, payer text, phone text, programme text, amount numeric, state text, submitted_at timestamp with time zone)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT 'programme'::text, p.id, public.payment_txn_norm(p.provider_reference), p.provider_reference, coalesce(p.provider_payment_id, ''), p.payer_name, coalesce(p.payer_phone, ''), p.programme,
    round(p.amount_paise / 100.0, 2), CASE p.status WHEN 'paid' THEN 'verified' WHEN 'failed' THEN 'rejected' ELSE 'unverified' END, p.created_at
  FROM public.programme_payments p WHERE coalesce(btrim(p.provider_reference), '') <> ''
  UNION ALL
  SELECT 'education'::text, e.id, public.payment_txn_norm(e.payment_reference), e.payment_reference, coalesce(e.ack_number, e.registration_id, ''), coalesce(e.student_name, ''), coalesce(e.mobile, ''), 'Education Support',
    coalesce(e.registration_fee, 0)::numeric, CASE e.payment_status WHEN 'paid' THEN 'verified' WHEN 'failed' THEN 'rejected' ELSE 'unverified' END, coalesce(e.payment_reference_at, e.created_at)
  FROM public.education_support_registrations e WHERE coalesce(btrim(e.payment_reference), '') <> ''
  UNION ALL
  SELECT 'crm'::text, c.id, public.payment_txn_norm(c.reference), c.reference, c.code, c.payer_name, '', 'Sales collection', c.amount,
    CASE c.status WHEN 'verified' THEN 'verified' WHEN 'rejected' THEN 'rejected' ELSE 'unverified' END, c.created_at
  FROM public.crm_collections c WHERE coalesce(btrim(c.reference), '') <> '' AND c.mode <> 'cash' AND c.form_record_id IS NULL
$function$;

-- A lead is Won once a verified payment is on it and its form is complete (only Education Support forms are filled in steps).
CREATE OR REPLACE FUNCTION public.crm_lead_try_win(_lead uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE l public.crm_leads; paid boolean := false; complete boolean := true;
BEGIN
  SELECT * INTO l FROM public.crm_leads WHERE id = _lead;
  IF NOT FOUND OR l.stage = 'won' THEN RETURN false; END IF;
  paid := EXISTS (SELECT 1 FROM public.crm_collections c WHERE c.lead_id = _lead AND c.status = 'verified');
  IF l.source = 'education' AND l.source_id IS NOT NULL THEN
    SELECT (e.form_status = 'completed'), (paid OR e.payment_status = 'paid') INTO complete, paid FROM public.education_support_registrations e WHERE e.id = l.source_id;
    complete := coalesce(complete, false); paid := coalesce(paid, false);
  ELSIF l.source_id IS NOT NULL AND NOT paid THEN
    paid := EXISTS (SELECT 1 FROM public.programme_payments p WHERE p.application_id = l.source_id AND p.status = 'paid');
  END IF;
  IF paid AND complete THEN
    UPDATE public.crm_leads SET stage = 'won', updated_at = now() WHERE id = _lead AND stage <> 'won';
    RETURN true;
  END IF;
  RETURN false;
END $function$;

-- Creates (or verifies) the collection for a verified form payment, credited to the lead's employee, then tries Won.
CREATE OR REPLACE FUNCTION public.crm_form_payment_sync(_source text, _id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE l record; v_ref text; v_amt numeric; v_on date; v_payer text; v_label text; ok boolean := false; existing uuid;
BEGIN
  IF _source = 'education' THEN
    SELECT e.payment_reference, coalesce(e.registration_fee, 0)::numeric, ((coalesce(e.payment_reference_at, now())) AT TIME ZONE 'Asia/Kolkata')::date, coalesce(e.student_name, ''),
           'Education Support ' || coalesce(e.ack_number, e.registration_id, ''), e.payment_status = 'paid'
      INTO v_ref, v_amt, v_on, v_payer, v_label, ok FROM public.education_support_registrations e WHERE e.id = _id;
  ELSIF _source = 'programme' THEN
    SELECT p.provider_reference, round(p.amount_paise / 100.0, 2), ((coalesce(p.paid_at, now())) AT TIME ZONE 'Asia/Kolkata')::date, p.payer_name, coalesce(nullif(p.programme, ''), 'Programme') || ' payment', p.status = 'paid'
      INTO v_ref, v_amt, v_on, v_payer, v_label, ok FROM public.programme_payments p WHERE p.id = _id;
  ELSE RETURN; END IF;
  IF NOT coalesce(ok, false) THEN RETURN; END IF;
  FOR l IN SELECT ld.id, ld.owner_id FROM public.crm_leads ld
           WHERE (_source = 'education' AND ld.source = 'education' AND ld.source_id = _id)
              OR (_source = 'programme' AND ld.source <> 'education' AND ld.source_id IS NOT NULL AND ld.source_id = (SELECT application_id FROM public.programme_payments WHERE id = _id))
  LOOP
    -- Forms credited to a volunteer already count as volunteer-sourced revenue, so they are not added a second time.
    IF l.owner_id IS NOT NULL AND v_amt > 0 AND NOT EXISTS (SELECT 1 FROM public.crm_collections WHERE form_source = _source AND form_record_id = _id)
       AND NOT EXISTS (SELECT 1 FROM public.volunteer_commissions vc WHERE vc.status <> 'reversed'
                       AND vc.source_id = CASE WHEN _source = 'education' THEN _id ELSE (SELECT application_id FROM public.programme_payments WHERE id = _id) END) THEN
      -- The employee may already have recorded this same payment by hand: verify that one instead of adding a second.
      existing := NULL;
      SELECT c.id INTO existing FROM public.crm_collections c
        WHERE c.lead_id = l.id AND c.status <> 'rejected' AND coalesce(btrim(v_ref), '') <> '' AND public.payment_txn_norm(c.reference) = public.payment_txn_norm(v_ref) LIMIT 1;
      IF existing IS NOT NULL THEN
        UPDATE public.crm_collections SET status = 'verified', verified_by = coalesce(verified_by, auth.uid()), verified_at = coalesce(verified_at, now()),
               verify_note = CASE WHEN verify_note = '' THEN 'Verified with the form payment' ELSE verify_note END
          WHERE id = existing AND status = 'unverified';
      ELSE
        INSERT INTO public.crm_collections (lead_id, owner_id, amount, collected_on, mode, reference, payer_name, note, status, recorded_by, verified_by, verified_at, verify_note, form_source, form_record_id)
        VALUES (l.id, l.owner_id, v_amt, v_on, 'gateway', left(coalesce(v_ref, ''), 80), left(coalesce(v_payer, ''), 120), left(v_label, 500), 'verified',
                coalesce(auth.uid(), l.owner_id), auth.uid(), now(), 'Verified form payment', _source, _id)
        ON CONFLICT DO NOTHING;
      END IF;
    END IF;
    PERFORM public.crm_lead_try_win(l.id);
  END LOOP;
END $function$;
REVOKE ALL ON FUNCTION public.crm_form_payment_sync(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.crm_lead_try_win(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_form_payment_sync(text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.crm_lead_try_win(uuid) TO service_role;

-- Triggers (one function per table; a failure never blocks a payment or form save).
CREATE OR REPLACE FUNCTION public.trg_edu_payment_to_crm() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.payment_status = 'paid' AND (OLD.payment_status IS DISTINCT FROM 'paid' OR OLD.form_status IS DISTINCT FROM NEW.form_status) THEN
    BEGIN PERFORM public.crm_form_payment_sync('education', NEW.id);
    EXCEPTION WHEN OTHERS THEN RAISE WARNING 'education payment to CRM skipped: %', SQLERRM; END;
  END IF;
  RETURN NEW;
END $function$;
DROP TRIGGER IF EXISTS edu_payment_to_crm ON public.education_support_registrations;
CREATE TRIGGER edu_payment_to_crm AFTER UPDATE OF payment_status, form_status ON public.education_support_registrations FOR EACH ROW EXECUTE FUNCTION public.trg_edu_payment_to_crm();

CREATE OR REPLACE FUNCTION public.trg_programme_payment_to_crm() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status = 'paid' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'paid') THEN
    BEGIN PERFORM public.crm_form_payment_sync('programme', NEW.id);
    EXCEPTION WHEN OTHERS THEN RAISE WARNING 'programme payment to CRM skipped: %', SQLERRM; END;
  END IF;
  RETURN NEW;
END $function$;
DROP TRIGGER IF EXISTS programme_payment_to_crm ON public.programme_payments;
CREATE TRIGGER programme_payment_to_crm AFTER INSERT OR UPDATE OF status ON public.programme_payments FOR EACH ROW EXECUTE FUNCTION public.trg_programme_payment_to_crm();

CREATE OR REPLACE FUNCTION public.trg_collection_won() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status = 'verified' AND NEW.lead_id IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'verified') THEN
    BEGIN PERFORM public.crm_lead_try_win(NEW.lead_id);
    EXCEPTION WHEN OTHERS THEN RAISE WARNING 'lead won skipped: %', SQLERRM; END;
  END IF;
  RETURN NEW;
END $function$;
DROP TRIGGER IF EXISTS collection_won ON public.crm_collections;
CREATE TRIGGER collection_won AFTER INSERT OR UPDATE OF status ON public.crm_collections FOR EACH ROW EXECUTE FUNCTION public.trg_collection_won();

-- A lead that gets its first employee later still gets the collection for an already-verified form payment.
CREATE OR REPLACE FUNCTION public.trg_lead_owner_payment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE p uuid;
BEGIN
  IF OLD.owner_id IS NULL AND NEW.owner_id IS NOT NULL AND NEW.source_id IS NOT NULL THEN
    BEGIN
      IF NEW.source = 'education' THEN PERFORM public.crm_form_payment_sync('education', NEW.source_id);
      ELSE FOR p IN SELECT id FROM public.programme_payments WHERE application_id = NEW.source_id AND status = 'paid' LOOP PERFORM public.crm_form_payment_sync('programme', p); END LOOP;
      END IF;
    EXCEPTION WHEN OTHERS THEN RAISE WARNING 'lead owner payment sync skipped: %', SQLERRM; END;
  END IF;
  RETURN NEW;
END $function$;
DROP TRIGGER IF EXISTS lead_owner_payment ON public.crm_leads;
CREATE TRIGGER lead_owner_payment AFTER UPDATE OF owner_id ON public.crm_leads FOR EACH ROW EXECUTE FUNCTION public.trg_lead_owner_payment();

REVOKE ALL ON FUNCTION public.trg_edu_payment_to_crm() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_programme_payment_to_crm() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_collection_won() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_lead_owner_payment() FROM PUBLIC, anon, authenticated;

-- Catch up existing data once: verified form payments become collections and finished, paid leads move to Won.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM public.education_support_registrations WHERE payment_status = 'paid' LOOP PERFORM public.crm_form_payment_sync('education', r.id); END LOOP;
  FOR r IN SELECT id FROM public.programme_payments WHERE status = 'paid' LOOP PERFORM public.crm_form_payment_sync('programme', r.id); END LOOP;
  FOR r IN SELECT DISTINCT lead_id FROM public.crm_collections WHERE status = 'verified' AND lead_id IS NOT NULL LOOP PERFORM public.crm_lead_try_win(r.lead_id); END LOOP;
END $$;

COMMIT;
