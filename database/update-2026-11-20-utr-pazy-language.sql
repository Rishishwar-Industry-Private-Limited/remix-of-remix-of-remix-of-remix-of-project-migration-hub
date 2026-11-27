-- 2026-11-20: UTR next to transaction ID, Admin delete of verified payments, Pazy card rule, Hinglish label store.
-- Same SQL as drizzle/migrations/0006 and 0007.
ALTER TABLE public.programme_payments ADD COLUMN IF NOT EXISTS bank_reference text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS payment_bank_reference text;
ALTER TABLE public.crm_collections ADD COLUMN IF NOT EXISTS bank_reference text NOT NULL DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS programme_payments_bank_reference_once ON public.programme_payments (public.payment_txn_norm(bank_reference))
  WHERE coalesce(btrim(bank_reference), '') <> '' AND status <> 'failed';
CREATE UNIQUE INDEX IF NOT EXISTS education_support_bank_reference_unique ON public.education_support_registrations (public.payment_txn_norm(payment_bank_reference))
  WHERE coalesce(btrim(payment_bank_reference), '') <> '';
CREATE INDEX IF NOT EXISTS crm_collections_utr_norm ON public.crm_collections (public.payment_txn_norm(bank_reference));

DROP FUNCTION IF EXISTS public.payment_directory(text, text, integer);
DROP FUNCTION IF EXISTS public.payment_txn_entries();
DROP FUNCTION IF EXISTS public.payment_txn_entries_for(text);

CREATE FUNCTION public.payment_txn_entries()
 RETURNS TABLE(source text, record_id uuid, txn_norm text, txn_raw text, ref_code text, payer text, phone text, programme text, amount numeric, state text, submitted_at timestamptz, utr_norm text, utr_raw text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT 'programme'::text, p.id, public.payment_txn_norm(p.provider_reference), p.provider_reference, coalesce(p.provider_payment_id, ''), p.payer_name, coalesce(p.payer_phone, ''), p.programme,
    round(p.amount_paise / 100.0, 2), CASE p.status WHEN 'paid' THEN 'verified' WHEN 'failed' THEN 'rejected' ELSE 'unverified' END, p.created_at,
    public.payment_txn_norm(p.bank_reference), coalesce(p.bank_reference, '')
  FROM public.programme_payments p WHERE coalesce(btrim(p.provider_reference), '') <> ''
  UNION ALL
  SELECT 'education'::text, e.id, public.payment_txn_norm(e.payment_reference), e.payment_reference, coalesce(e.ack_number, e.registration_id, ''), coalesce(e.student_name, ''), coalesce(e.mobile, ''), 'Education Support',
    coalesce(e.registration_fee, 0)::numeric, CASE e.payment_status WHEN 'paid' THEN 'verified' WHEN 'failed' THEN 'rejected' ELSE 'unverified' END, coalesce(e.payment_reference_at, e.created_at),
    public.payment_txn_norm(e.payment_bank_reference), coalesce(e.payment_bank_reference, '')
  FROM public.education_support_registrations e WHERE coalesce(btrim(e.payment_reference), '') <> ''
  UNION ALL
  SELECT 'crm'::text, c.id, public.payment_txn_norm(c.reference), c.reference, c.code, c.payer_name, '', 'Sales collection', c.amount,
    CASE c.status WHEN 'verified' THEN 'verified' WHEN 'rejected' THEN 'rejected' ELSE 'unverified' END, c.created_at,
    public.payment_txn_norm(c.bank_reference), coalesce(c.bank_reference, '')
  FROM public.crm_collections c WHERE coalesce(btrim(c.reference), '') <> '' AND c.mode <> 'cash' AND c.form_record_id IS NULL
$function$;

CREATE FUNCTION public.payment_txn_entries_for(_txn text)
 RETURNS TABLE(source text, record_id uuid, txn_norm text, txn_raw text, ref_code text, payer text, phone text, programme text, amount numeric, state text, submitted_at timestamptz, utr_norm text, utr_raw text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT e.* FROM public.payment_txn_entries() e
  WHERE coalesce(_txn, '') <> '' AND (e.txn_norm = _txn OR e.utr_norm = _txn)
$function$;

CREATE OR REPLACE FUNCTION public.payment_key_count(_txn text, _utr text DEFAULT '', _forms_only boolean DEFAULT false, _exclude uuid DEFAULT NULL)
 RETURNS integer
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT count(*)::integer FROM public.payment_txn_entries() e
  WHERE e.state <> 'rejected' AND (_exclude IS NULL OR e.record_id <> _exclude) AND (NOT _forms_only OR e.source <> 'crm')
    AND ((public.payment_txn_norm(_txn) <> '' AND public.payment_txn_norm(_txn) IN (e.txn_norm, e.utr_norm))
      OR (public.payment_txn_norm(_utr) <> '' AND public.payment_txn_norm(_utr) IN (e.txn_norm, e.utr_norm)))
$function$;

CREATE FUNCTION public.payment_directory(_search text DEFAULT ''::text, _state text DEFAULT 'all'::text, _limit integer DEFAULT 300)
 RETURNS TABLE(source text, record_id uuid, txn_id text, ref_code text, payer text, phone text, programme text, amount numeric, state text, submitted_at timestamptz, same_txn_count integer, in_gateway boolean, verified_by_bulk boolean, utr text)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE q text := public.payment_txn_norm(_search); s text := lower(btrim(coalesce(_search, '')));
BEGIN
  IF NOT public.payment_staff() THEN RAISE EXCEPTION 'Admin, Accounts or Support access required'; END IF;
  RETURN QUERY
  WITH e AS MATERIALIZED (SELECT * FROM public.payment_txn_entries()),
  x AS (
    SELECT e.*, (SELECT count(*)::integer FROM e e2 WHERE e2.state <> 'rejected'
                  AND (e2.txn_norm IN (e.txn_norm, nullif(e.utr_norm, '')) OR (e2.utr_norm <> '' AND e2.utr_norm IN (e.txn_norm, nullif(e.utr_norm, ''))))) AS n
    FROM e
    WHERE (s = '' OR e.txn_norm LIKE '%' || q || '%' OR e.utr_norm LIKE '%' || q || '%' OR lower(e.ref_code) LIKE '%' || s || '%' OR lower(e.payer) LIKE '%' || s || '%' OR e.phone LIKE '%' || s || '%')
  )
  SELECT x.source, x.record_id, x.txn_raw, x.ref_code, x.payer, x.phone, x.programme, x.amount, x.state, x.submitted_at, x.n,
    EXISTS (SELECT 1 FROM public.payment_gateway_rows g WHERE g.txn_id = x.txn_norm OR (x.utr_norm <> '' AND g.txn_id = x.utr_norm)),
    EXISTS (SELECT 1 FROM public.payment_verification_log l WHERE l.source = x.source AND l.record_id = x.record_id AND l.method IN ('bulk','auto') AND l.action = 'verified'),
    x.utr_raw
  FROM x
  WHERE (_state = 'all' OR (_state = 'suspect' AND x.n > 1 AND x.state <> 'rejected') OR x.state = _state)
  ORDER BY (x.n > 1 AND x.state = 'unverified') DESC, (x.state = 'unverified') DESC, x.submitted_at DESC
  LIMIT least(greatest(coalesce(_limit, 300), 1), 1000);
END $function$;

CREATE OR REPLACE FUNCTION public.payment_mark(_source text, _id uuid, _approve boolean, _note text DEFAULT ''::text)
 RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v record; n integer; r text; note text := btrim(coalesce(_note, '')); is_admin boolean := public.has_role(auth.uid(), 'admin');
BEGIN
  IF NOT public.payment_staff() THEN RAISE EXCEPTION 'Admin, Accounts or Support access required'; END IF;
  IF _approve IS NULL THEN RAISE EXCEPTION 'Choose verify or reject'; END IF;
  IF NOT _approve AND note = '' AND NOT is_admin THEN RAISE EXCEPTION 'Write why the payment is rejected'; END IF;
  SELECT * INTO v FROM (SELECT * FROM public.payment_txn_entries() e WHERE e.source = _source AND e.record_id = _id) x;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found'; END IF;
  IF v.state <> 'unverified' THEN RAISE EXCEPTION 'This payment is already %', v.state; END IF;
  n := public.payment_key_count(v.txn_norm, v.utr_norm);
  IF _approve AND n > 1 THEN
    IF NOT public.fin_access() THEN RAISE EXCEPTION 'Suspect: this transaction ID / UTR is on % entries. Only Admin or Accounts can verify it.', n; END IF;
    IF note = '' THEN RAISE EXCEPTION 'Suspect: this transaction ID / UTR is on % entries. Write a note saying why this one is genuine.', n; END IF;
  END IF;
  r := public._payment_apply(_source, _id, _approve, note, 'manual', NULL);
  IF r = 'own_collection' THEN RAISE EXCEPTION 'A different person must verify a sales collection'; END IF;
  IF r = 'needs_accounts' THEN RAISE EXCEPTION 'Sales collections are verified by Accounts or Admin'; END IF;
  IF r = 'skipped' THEN RAISE EXCEPTION 'This payment was already decided'; END IF;
  RETURN r;
END $function$;

CREATE OR REPLACE FUNCTION public.payment_delete(_source text, _id uuid, _note text DEFAULT ''::text)
 RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v record; removed integer := 0;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v FROM public.payment_txn_entries() e WHERE e.source = _source AND e.record_id = _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found'; END IF;
  IF _source IN ('programme', 'education') THEN
    DELETE FROM public.crm_collections WHERE form_source = _source AND form_record_id = _id;
    GET DIAGNOSTICS removed = ROW_COUNT;
  END IF;
  IF _source = 'programme' THEN
    DELETE FROM public.programme_payments WHERE id = _id;
  ELSIF _source = 'education' THEN
    UPDATE public.education_support_registrations
      SET payment_reference = NULL, payment_bank_reference = NULL, payment_status = 'pending'
      WHERE id = _id;
  ELSIF _source = 'crm' THEN
    DELETE FROM public.crm_collections WHERE id = _id;
  ELSE
    RAISE EXCEPTION 'Unknown payment source';
  END IF;
  INSERT INTO public.audit_logs (actor_id, action, entity, entity_id, details)
  VALUES (auth.uid(), 'payment_deleted', _source, _id::text,
          jsonb_build_object('txn_id', v.txn_raw, 'utr', v.utr_raw, 'amount', v.amount, 'payer', v.payer, 'state', v.state,
                             'revenue_rows_removed', removed, 'note', btrim(coalesce(_note, ''))));
  RETURN 'deleted';
END $function$;

CREATE OR REPLACE FUNCTION public.payment_auto_match()
 RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE t text; u text; k text; g record; m record;
BEGIN
  IF TG_TABLE_NAME = 'programme_payments' THEN t := public.payment_txn_norm(NEW.provider_reference); u := public.payment_txn_norm(NEW.bank_reference);
  ELSIF TG_TABLE_NAME = 'education_support_registrations' THEN t := public.payment_txn_norm(NEW.payment_reference); u := public.payment_txn_norm(NEW.payment_bank_reference);
  ELSE RETURN NEW; END IF;
  FOREACH k IN ARRAY ARRAY[t, u] LOOP
    CONTINUE WHEN coalesce(k, '') = '';
    BEGIN
      SELECT r.amount, r.import_id INTO g FROM public.payment_gateway_rows r WHERE r.txn_id = k AND r.result = 'unmatched' ORDER BY r.created_at DESC LIMIT 1;
      IF FOUND THEN
        SELECT * INTO m FROM public._payment_match_txn(k, g.amount, false, g.import_id, 'auto');
        IF m.result <> 'unmatched' THEN
          UPDATE public.payment_gateway_rows SET result = m.result, reason = coalesce(m.reason, ''), matched_source = m.m_source, matched_id = m.m_id WHERE txn_id = k AND result = 'unmatched';
          EXIT;
        END IF;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'payment auto match skipped: %', SQLERRM;
    END;
  END LOOP;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.payment_bulk_verify(_file_name text, _rows jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE imp uuid; x jsonb; t text; u text; amt numeric; cnt jsonb; m record;
  tot integer := 0; mat integer := 0; already integer := 0; un integer := 0; sus integer := 0;
BEGIN
  IF NOT public.payment_staff(true) THEN RAISE EXCEPTION 'Admin or Accounts access required'; END IF;
  IF jsonb_typeof(_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(_rows) = 0 THEN RAISE EXCEPTION 'The file has no transaction IDs'; END IF;
  IF jsonb_array_length(_rows) > 5000 THEN RAISE EXCEPTION 'Upload at most 5,000 rows at a time'; END IF;
  INSERT INTO public.payment_gateway_imports (file_name) VALUES (left(coalesce(_file_name, ''), 200)) RETURNING id INTO imp;
  SELECT coalesce(jsonb_object_agg(k, c), '{}'::jsonb) INTO cnt
    FROM (SELECT public.payment_txn_norm(coalesce(nullif(y->>'txn', ''), y->>'utr')) AS k, count(*) AS c FROM jsonb_array_elements(_rows) y GROUP BY 1) z WHERE k <> '';
  FOR x IN SELECT * FROM jsonb_array_elements(_rows) LOOP
    t := left(public.payment_txn_norm(x->>'txn'), 80);
    u := left(public.payment_txn_norm(x->>'utr'), 80);
    IF length(t) < 4 THEN t := u; u := ''; END IF;
    IF length(t) < 4 THEN CONTINUE; END IF;
    amt := CASE WHEN coalesce(x->>'amount', '') ~ '^[0-9]+(\.[0-9]+)?$' THEN (x->>'amount')::numeric ELSE NULL END;
    SELECT * INTO m FROM public._payment_match_txn(t, amt, coalesce((cnt->>t)::integer, 0) > 1, imp, 'bulk');
    IF m.result = 'unmatched' AND length(u) >= 4 AND u <> t THEN
      SELECT * INTO m FROM public._payment_match_txn(u, amt, false, imp, 'bulk');
      IF m.result <> 'unmatched' THEN t := u; END IF;
    END IF;
    INSERT INTO public.payment_gateway_rows (import_id, txn_id, amount, paid_on, payer, result, reason, matched_source, matched_id)
    VALUES (imp, t, amt, left(coalesce(x->>'date', ''), 40), left(coalesce(x->>'payer', ''), 120), m.result, coalesce(m.reason, ''), m.m_source, m.m_id);
    tot := tot + 1;
    IF m.result = 'matched' THEN mat := mat + 1; ELSIF m.result = 'already_verified' THEN already := already + 1;
    ELSIF m.result = 'suspect' THEN sus := sus + 1; ELSE un := un + 1; END IF;
  END LOOP;
  UPDATE public.payment_gateway_imports SET total_rows = tot, matched = mat, already_verified = already, unmatched = un, suspect = sus WHERE id = imp;
  RETURN jsonb_build_object('import_id', imp, 'total', tot, 'matched', mat, 'already_verified', already, 'unmatched', un, 'suspect', sus);
END $function$;

CREATE OR REPLACE FUNCTION public.education_payment_ref_lock()
 RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin') AND (
       (coalesce(OLD.payment_reference, '') <> '' AND NEW.payment_reference IS DISTINCT FROM OLD.payment_reference)
    OR (coalesce(OLD.payment_bank_reference, '') <> '' AND NEW.payment_bank_reference IS DISTINCT FROM OLD.payment_bank_reference)) THEN
    RAISE EXCEPTION 'Payment ID / UTR is locked; only Admin can change it';
  END IF;
  RETURN NEW;
END $function$;

DROP FUNCTION IF EXISTS public.crm_record_collection(uuid, uuid, numeric, date, text, text, text, text);
CREATE FUNCTION public.crm_record_collection(_lead uuid, _owner uuid, _amount numeric, _date date, _mode text, _reference text, _payer text, _note text, _bank_reference text DEFAULT '')
 RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_owner uuid:=_owner; v_lead_owner uuid; v_code text; v_ref text:=btrim(coalesce(_reference,'')); v_utr text:=btrim(coalesce(_bank_reference,''));
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
 IF NOT public.has_role(auth.uid(),'admin') AND public.crm_sales_role(auth.uid()) IS NULL THEN RAISE EXCEPTION 'Sales access required'; END IF;
 IF _lead IS NOT NULL THEN
  SELECT owner_id INTO v_lead_owner FROM public.crm_leads WHERE id=_lead;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lead not found'; END IF;
  v_owner:=coalesce(v_owner,v_lead_owner);
  IF v_lead_owner IS NOT NULL AND v_owner IS DISTINCT FROM v_lead_owner THEN RAISE EXCEPTION 'Collection owner must match lead owner'; END IF;
 END IF;
 v_owner:=coalesce(v_owner,auth.uid());
 IF public.crm_sales_role(v_owner) IS NULL THEN RAISE EXCEPTION 'Active sales owner required'; END IF;
 IF NOT public.has_role(auth.uid(),'admin') AND NOT public.crm_can_access(v_owner) THEN RAISE EXCEPTION 'Owner outside your team'; END IF;
 IF _date IS NULL OR _date>(now() AT TIME ZONE 'Asia/Kolkata')::date THEN RAISE EXCEPTION 'Valid collection date required'; END IF;
 IF _mode<>'cash' AND v_ref='' AND v_utr='' THEN RAISE EXCEPTION 'Enter the transaction ID or the bank reference / UTR number'; END IF;
 IF length(v_ref)>80 OR length(v_utr)>80 OR length(_payer)>120 OR length(_note)>500 THEN RAISE EXCEPTION 'Collection text too long'; END IF;
 INSERT INTO public.crm_collections(lead_id,owner_id,amount,collected_on,mode,reference,bank_reference,payer_name,note,recorded_by)
 VALUES(_lead,v_owner,_amount,_date,_mode,CASE WHEN v_ref<>'' THEN v_ref ELSE v_utr END,v_utr,coalesce(_payer,''),coalesce(_note,''),auth.uid()) RETURNING code INTO v_code;
 RETURN v_code;
END $function$;

CREATE OR REPLACE FUNCTION public.crm_form_payment_sync(_source text, _id uuid)
 RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE l record; v_ref text; v_utr text; v_amt numeric; v_on date; v_payer text; v_label text; ok boolean := false; existing uuid;
BEGIN
  IF _source = 'education' THEN
    SELECT e.payment_reference, e.payment_bank_reference, coalesce(e.registration_fee, 0)::numeric, ((coalesce(e.payment_reference_at, now())) AT TIME ZONE 'Asia/Kolkata')::date, coalesce(e.student_name, ''),
           'Education Support ' || coalesce(e.ack_number, e.registration_id, ''), e.payment_status = 'paid'
      INTO v_ref, v_utr, v_amt, v_on, v_payer, v_label, ok FROM public.education_support_registrations e WHERE e.id = _id;
  ELSIF _source = 'programme' THEN
    SELECT p.provider_reference, p.bank_reference, round(p.amount_paise / 100.0, 2), ((coalesce(p.paid_at, now())) AT TIME ZONE 'Asia/Kolkata')::date, p.payer_name, coalesce(nullif(p.programme, ''), 'Programme') || ' payment', p.status = 'paid'
      INTO v_ref, v_utr, v_amt, v_on, v_payer, v_label, ok FROM public.programme_payments p WHERE p.id = _id;
  ELSE RETURN; END IF;
  IF NOT coalesce(ok, false) THEN RETURN; END IF;
  FOR l IN SELECT ld.id, ld.owner_id FROM public.crm_leads ld
           WHERE (_source = 'education' AND ld.source = 'education' AND ld.source_id = _id)
              OR (_source = 'programme' AND ld.source <> 'education' AND ld.source_id IS NOT NULL AND ld.source_id = (SELECT application_id FROM public.programme_payments WHERE id = _id))
  LOOP
    IF l.owner_id IS NOT NULL AND v_amt > 0 AND NOT EXISTS (SELECT 1 FROM public.crm_collections WHERE form_source = _source AND form_record_id = _id)
       AND NOT EXISTS (SELECT 1 FROM public.volunteer_commissions vc WHERE vc.status <> 'reversed'
                       AND vc.source_id = CASE WHEN _source = 'education' THEN _id ELSE (SELECT application_id FROM public.programme_payments WHERE id = _id) END) THEN
      existing := NULL;
      SELECT c.id INTO existing FROM public.crm_collections c
        WHERE c.lead_id = l.id AND c.status <> 'rejected'
          AND ((coalesce(btrim(v_ref), '') <> '' AND public.payment_txn_norm(v_ref) IN (public.payment_txn_norm(c.reference), public.payment_txn_norm(c.bank_reference)))
            OR (coalesce(btrim(v_utr), '') <> '' AND public.payment_txn_norm(v_utr) IN (public.payment_txn_norm(c.reference), public.payment_txn_norm(c.bank_reference))))
        LIMIT 1;
      IF existing IS NOT NULL THEN
        UPDATE public.crm_collections SET status = 'verified', verified_by = coalesce(verified_by, auth.uid()), verified_at = coalesce(verified_at, now()),
               verify_note = CASE WHEN verify_note = '' THEN 'Verified with the form payment' ELSE verify_note END,
               bank_reference = CASE WHEN bank_reference = '' THEN left(coalesce(v_utr, ''), 80) ELSE bank_reference END
          WHERE id = existing AND status = 'unverified';
      ELSE
        INSERT INTO public.crm_collections (lead_id, owner_id, amount, collected_on, mode, reference, bank_reference, payer_name, note, status, recorded_by, verified_by, verified_at, verify_note, form_source, form_record_id)
        VALUES (l.id, l.owner_id, v_amt, v_on, 'gateway', left(coalesce(v_ref, ''), 80), left(coalesce(v_utr, ''), 80), left(coalesce(v_payer, ''), 120), left(v_label, 500), 'verified',
                coalesce(auth.uid(), l.owner_id), auth.uid(), now(), 'Verified form payment', _source, _id)
        ON CONFLICT DO NOTHING;
      END IF;
    END IF;
    PERFORM public.crm_lead_try_win(l.id);
  END LOOP;
END $function$;

REVOKE ALL ON FUNCTION public.payment_txn_entries() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.payment_txn_entries_for(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.payment_key_count(text, text, boolean, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.payment_directory(text, text, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.crm_record_collection(uuid, uuid, numeric, date, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_txn_entries() TO service_role;
GRANT EXECUTE ON FUNCTION public.payment_txn_entries_for(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.payment_key_count(text, text, boolean, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.payment_directory(text, text, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.crm_record_collection(uuid, uuid, numeric, date, text, text, text, text, text) TO authenticated, service_role;CREATE OR REPLACE FUNCTION public.hr_attendance_pct(_user uuid, _from date, _to date)
 RETURNS numeric
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN count(*) = 0 THEN 0 ELSE round(100.0 * sum(CASE status WHEN 'present' THEN 1 WHEN 'wfh' THEN 1 WHEN 'half_day' THEN 0.5 ELSE 0 END) / count(*), 1) END
  FROM public.attendance_records WHERE user_id = _user AND day BETWEEN _from AND _to AND status IN ('present','wfh','half_day','absent','leave')
$function$;

CREATE OR REPLACE FUNCTION public.hr_pazy_eligible(_user uuid, _on date)
 RETURNS boolean
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE j date;
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() <> _user AND NOT public.has_role(auth.uid(), 'admin') AND NOT public.hr_or_finance() THEN RETURN false; END IF;
  SELECT joining_date INTO j FROM public.hr_employee_master WHERE user_id = _user;
  IF j IS NULL OR _on < (j + interval '3 months')::date THEN RETURN false; END IF;
  RETURN public.hr_attendance_pct(_user, greatest(j, _on - 90), _on) >= 80;
END $function$;

CREATE OR REPLACE FUNCTION public.hr_pazy_status(_user uuid, _on date DEFAULT ((now() AT TIME ZONE 'Asia/Kolkata')::date))
 RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE j date; pct numeric := 0; months_ok boolean := false;
BEGIN
  IF auth.uid() IS NULL OR (auth.uid() <> _user AND NOT public.has_role(auth.uid(), 'admin') AND NOT public.hr_or_finance()) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;
  SELECT joining_date INTO j FROM public.hr_employee_master WHERE user_id = _user;
  IF j IS NOT NULL THEN
    months_ok := _on >= (j + interval '3 months')::date;
    pct := public.hr_attendance_pct(_user, greatest(j, _on - 90), _on);
  END IF;
  RETURN jsonb_build_object('joining_date', j, 'eligible_from', CASE WHEN j IS NULL THEN NULL ELSE (j + interval '3 months')::date END,
    'attendance_pct', pct, 'eligible', j IS NOT NULL AND months_ok AND pct >= 80);
END $function$;

REVOKE ALL ON FUNCTION public.hr_attendance_pct(uuid, date, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.hr_pazy_eligible(uuid, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.hr_pazy_status(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hr_attendance_pct(uuid, date, date) TO service_role;
GRANT EXECUTE ON FUNCTION public.hr_pazy_eligible(uuid, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.hr_pazy_status(uuid, date) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.hr_salary_compute()
 RETURNS trigger
 LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE parts numeric; pz numeric := 0;
BEGIN
  parts := coalesce(NEW.basic,0) + coalesce(NEW.hra,0) + coalesce(NEW.allowances,0) + NEW.conveyance + NEW.special_allowance
         + NEW.wfh_desk + NEW.mobile_recharge + NEW.other_allowances;
  IF parts > 0 THEN NEW.monthly_gross := parts; END IF;
  IF coalesce(NEW.pazy_card, 0) > 0 AND public.hr_pazy_eligible(NEW.user_id, (now() AT TIME ZONE 'Asia/Kolkata')::date) THEN pz := NEW.pazy_card; END IF;
  NEW.net_pay := greatest(coalesce(NEW.monthly_gross,0) + NEW.performance_incentive + pz - coalesce(NEW.deductions,0), 0);
  RETURN NEW;
END $function$;

ALTER TABLE public.hr_payslips ADD COLUMN IF NOT EXISTS pazy_card numeric NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.ui_translations (
  source text PRIMARY KEY CHECK (length(source) BETWEEN 1 AND 200),
  hinglish text NOT NULL CHECK (length(hinglish) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.ui_translations TO authenticated;
GRANT ALL ON public.ui_translations TO service_role;
ALTER TABLE public.ui_translations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Signed-in users read UI translations" ON public.ui_translations;
CREATE POLICY "Signed-in users read UI translations" ON public.ui_translations FOR SELECT TO authenticated USING (true);

CREATE OR REPLACE FUNCTION public.hr_generate_payroll(_month date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE m date:=date_trunc('month',_month)::date; s record; a record; r record; p hr_payslips; n integer:=0; days numeric; inc numeric; reimb numeric; pz numeric; recovery numeric; take numeric; owed numeric; available numeric; slab jsonb;
  sm record; st record; linked boolean:=coalesce((SELECT collection_attendance FROM crm_pay_settings WHERE id),true); rev_for_slab numeric; rev_for_pay numeric; tgt numeric;
  divisor numeric; wd integer:=coalesce((SELECT working_days FROM crm_salary_rules WHERE id),22); gate jsonb; gate_ok boolean;
  default_gates jsonb:='{"JBDE":{"team":null,"individual":20},"BDE":{"team":null,"individual":20},"BDM":{"team":52.5,"individual":30},"ASM":{"team":65.5,"individual":45},"SM":{"team":75,"individual":50},"SSM":{"team":85,"individual":60}}';
BEGIN
 IF auth.uid() IS NULL OR NOT hr_or_finance() THEN RAISE EXCEPTION 'Forbidden'; END IF;
 IF m IS NULL THEN RAISE EXCEPTION 'Month required'; END IF;
 PERFORM pg_advisory_xact_lock(272002);
 FOR s IN SELECT ss.*,o.verified_revenue,o.revenue_target,o.plan_active,o.plan_slabs FROM hr_salary_structures ss JOIN hr_people_overview(m) o ON o.user_id=ss.user_id WHERE ss.effective_from<m+interval '1 month' AND NOT EXISTS(SELECT 1 FROM hr_employee_master em WHERE em.user_id=ss.user_id AND em.status IN ('inactive','exited')) LOOP
  SELECT * INTO p FROM hr_payslips WHERE user_id=s.user_id AND month=m FOR UPDATE;
  IF FOUND AND p.status<>'draft' THEN CONTINUE; END IF;
  IF p.id IS NULL THEN
   INSERT INTO hr_payslips(user_id,month,created_by) VALUES(s.user_id,m,auth.uid()) RETURNING * INTO p;
  END IF;
  DELETE FROM hr_payslip_items WHERE payslip_id=p.id;
  SELECT * INTO sm FROM crm_sales_month(s.user_id,m);
  gate_ok:=true;
  IF linked AND sm.sales_role IS NOT NULL THEN
   divisor:=wd;
   days:=greatest(0,wd-least(wd,crm_sales_paid_days(s.user_id,m)));
   SELECT * INTO st FROM crm_sales_target_month(s.user_id,m);
   IF sm.sales_role IN ('BDE','JBDE') THEN rev_for_slab:=st.individual_achieved; rev_for_pay:=st.individual_direct; tgt:=st.individual_target;
   ELSE rev_for_slab:=st.team_achieved; rev_for_pay:=st.team_direct; tgt:=st.team_target; END IF;
   gate:=coalesce((SELECT g.gates->sm.sales_role FROM crm_salary_rules g WHERE g.id), default_gates->sm.sales_role);
   gate_ok:=st.individual_target>0 AND floor(st.individual_achieved/st.individual_target*1000)/10>=coalesce((gate->>'individual')::numeric,0)
     AND (gate->'team' IS NULL OR jsonb_typeof(gate->'team')='null' OR (st.team_target>0 AND floor(st.team_achieved/st.team_target*1000)/10>=(gate->>'team')::numeric));
  ELSE
   divisor:=30;
   SELECT coalesce(sum(CASE status WHEN 'absent' THEN 1 WHEN 'half_day' THEN 0.5 ELSE 0 END),0) INTO days FROM attendance_records WHERE user_id=s.user_id AND day>=m AND day<m+interval '1 month';
   rev_for_slab:=coalesce(s.verified_revenue,0); rev_for_pay:=coalesce(s.verified_revenue,0); tgt:=coalesce(s.revenue_target,0);
  END IF;
  inc:=0; slab:=NULL;
  IF s.plan_active AND tgt>0 AND gate_ok THEN
   SELECT x INTO slab FROM jsonb_array_elements(coalesce(s.plan_slabs,'[]')) x WHERE (x->>'min')::numeric<=floor(rev_for_slab/tgt*100) ORDER BY (x->>'min')::numeric DESC LIMIT 1;
   IF slab IS NOT NULL THEN inc:=round(rev_for_pay*(slab->>'rate')::numeric/100+(slab->>'bonus')::numeric); END IF;
  END IF;
  reimb:=0;
  FOR r IN SELECT q.* FROM requests q WHERE q.applicant_id=s.user_id AND q.type='reimbursement' AND q.status IN ('approved','paid') AND q.updated_at<m+interval '1 month' AND NOT EXISTS(SELECT 1 FROM hr_payslip_items i WHERE i.request_id=q.id AND i.kind='reimbursement') ORDER BY q.created_at FOR UPDATE LOOP
   INSERT INTO hr_payslip_items(payslip_id,user_id,kind,amount,label,request_id) VALUES(p.id,s.user_id,'reimbursement',coalesce(r.amount,0),r.title,r.id);
   reimb:=reimb+coalesce(r.amount,0);
  END LOOP;
  pz:=CASE WHEN coalesce(s.pazy_card,0)>0 AND hr_pazy_eligible(s.user_id,(m+interval '1 month'-interval '1 day')::date) THEN s.pazy_card ELSE 0 END;
  available:=greatest(0,s.monthly_gross-s.deductions-round(s.monthly_gross/divisor*days,2)+inc+reimb+pz); recovery:=0;
  FOR a IN SELECT * FROM hr_advances WHERE user_id=s.user_id AND status='active' AND start_month<=m ORDER BY start_month,created_at,id FOR UPDATE LOOP
   SELECT greatest(0,a.amount-coalesce(sum(i.amount),0)) INTO owed FROM hr_payslip_items i JOIN hr_payslips ps ON ps.id=i.payslip_id WHERE i.advance_id=a.id AND ps.id<>p.id;
   take:=greatest(0,least(a.monthly_recovery,owed,available-recovery));
   IF take>0 THEN INSERT INTO hr_payslip_items(payslip_id,user_id,kind,amount,label,advance_id) VALUES(p.id,s.user_id,'advance_recovery',take,'Salary advance recovery',a.id); END IF;
   recovery:=recovery+take;
  END LOOP;
  UPDATE hr_payslips SET basic=s.basic,hra=s.hra,allowances=s.allowances,gross=s.monthly_gross,deductions=s.deductions,lop_days=days,lop_amount=round(s.monthly_gross/divisor*days,2),incentive=inc,pazy_card=pz,reimbursement=reimb,advance_recovery=recovery,net=greatest(0,available-recovery),updated_at=now() WHERE id=p.id;
  n:=n+1; p:=NULL;
 END LOOP;
 RETURN n;
END $function$;