CREATE TABLE IF NOT EXISTS public.letter_gard_reference_counters (
  year integer NOT NULL,
  scope_key text NOT NULL,
  serial bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (year, scope_key)
);

GRANT SELECT ON public.letter_gard_reference_counters TO authenticated;
GRANT ALL ON public.letter_gard_reference_counters TO service_role;

ALTER TABLE public.letter_gard_reference_counters ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lg_ref_counters_read ON public.letter_gard_reference_counters;
CREATE POLICY lg_ref_counters_read ON public.letter_gard_reference_counters
  FOR SELECT TO authenticated
  USING ((select public.letter_gard_allowed()));

CREATE OR REPLACE FUNCTION public.letter_gard_code_slug(_label text, _fallback text DEFAULT 'GEN')
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v text := lower(trim(coalesce(_label, '')));
  cleaned text;
BEGIN
  IF v = '' THEN RETURN _fallback; END IF;
  IF v LIKE '%human resource%' OR v LIKE '%hr & employee%' OR v = 'hr' OR v = 'employment' THEN RETURN 'HR'; END IF;
  IF v LIKE '%administration%' OR v LIKE '%office management%' OR v = 'admin' THEN RETURN 'ADMIN'; END IF;
  IF v LIKE '%finance%' OR v LIKE '%accounts%' OR v LIKE '%payment%' THEN RETURN 'FIN'; END IF;
  IF v LIKE '%legal%' OR v LIKE '%compliance%' OR v LIKE '%mou%' OR v LIKE '%agreement%' THEN RETURN 'LEGAL'; END IF;
  IF v LIKE '%business correspondence%' OR v LIKE '%business proposal%' OR v LIKE '%partnership%' THEN RETURN 'BIZ'; END IF;
  IF v LIKE '%official communication%' OR v LIKE '%government%' THEN RETURN 'OFF'; END IF;
  IF v LIKE '%client%' THEN RETURN 'CLIENT'; END IF;
  IF v LIKE '%vendor%' THEN RETURN 'VENDOR'; END IF;
  IF v LIKE '%marketing%' THEN RETURN 'MKT'; END IF;
  IF v LIKE '%sales%' THEN RETURN 'SALES'; END IF;
  IF v LIKE '%support%' THEN RETURN 'SUP'; END IF;
  IF v LIKE '%venture%' OR v LIKE '%startup%' OR v LIKE '%funding%' THEN RETURN 'VEN'; END IF;
  IF v LIKE '%job offer%' OR v = 'offer letter' OR v = 'offer' THEN RETURN 'OFFER'; END IF;
  IF v LIKE '%appointment%' THEN RETURN 'APPT'; END IF;
  IF v LIKE '%confirmation%' THEN RETURN 'CONF'; END IF;
  IF v LIKE '%probation%' THEN RETURN 'PROB'; END IF;
  IF v LIKE '%promotion%' THEN RETURN 'PROMO'; END IF;
  IF v LIKE '%salary revision%' THEN RETURN 'SALREV'; END IF;
  IF v LIKE '%salary increment%' THEN RETURN 'INCR'; END IF;
  IF v LIKE '%salary certificate%' THEN RETURN 'SALCRT'; END IF;
  IF v LIKE '%transfer%' THEN RETURN 'TRNS'; END IF;
  IF v LIKE '%warning%' THEN RETURN 'WARN'; END IF;
  IF v LIKE '%show cause%' THEN RETURN 'SCN'; END IF;
  IF v LIKE '%performance improvement%' OR v LIKE '%pip%' THEN RETURN 'PIP'; END IF;
  IF v LIKE '%suspension%' THEN RETURN 'SUSP'; END IF;
  IF v LIKE '%resignation%' THEN RETURN 'RESIGN'; END IF;
  IF v LIKE '%relieving%' THEN RETURN 'RELV'; END IF;
  IF v LIKE '%experience%' THEN RETURN 'EXP'; END IF;
  IF v LIKE '%termination%' THEN RETURN 'TERM'; END IF;
  IF v LIKE '%appreciation%' THEN RETURN 'APPR'; END IF;
  IF v LIKE '%no objection%' OR v LIKE '%noc%' THEN RETURN 'NOC'; END IF;
  IF v LIKE '%verification%' THEN RETURN 'VERIF'; END IF;
  IF v LIKE '%circular%' THEN RETURN 'CIRC'; END IF;
  IF v LIKE '%office order%' THEN RETURN 'ORDER'; END IF;
  IF v LIKE '%memo%' THEN RETURN 'MEMO'; END IF;
  IF v LIKE '%meeting invitation%' THEN RETURN 'MTGINV'; END IF;
  IF v LIKE '%meeting confirmation%' THEN RETURN 'MTGCNF'; END IF;
  IF v LIKE '%meeting minutes%' OR v LIKE '%mom%' THEN RETURN 'MOM'; END IF;
  IF v LIKE '%policy%' THEN RETURN 'POL'; END IF;
  IF v LIKE '%notice%' THEN RETURN 'NOTICE'; END IF;
  IF v LIKE '%authorization%' OR v LIKE '%authorisation%' THEN RETURN 'AUTH'; END IF;
  IF v LIKE '%invitation%' THEN RETURN 'INV'; END IF;
  IF v LIKE '%complaint%' THEN RETURN 'CMPL'; END IF;
  IF v LIKE '%collaboration%' THEN RETURN 'COLLAB'; END IF;
  IF v LIKE '%resolution%' THEN RETURN 'RES'; END IF;
  cleaned := upper(regexp_replace(trim(_label), '[^A-Za-z0-9]+', '', 'g'));
  IF length(cleaned) = 0 THEN RETURN _fallback; END IF;
  RETURN left(cleaned, 8);
END $$;

CREATE OR REPLACE FUNCTION public.letter_gard_ref_scope(_category text, _letter_type text DEFAULT '')
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  parent_name text := trim(split_part(coalesce(_category, ''), ' / ', 1));
  child_name text := trim(split_part(coalesce(_category, ''), ' / ', 2));
  ltype text := trim(coalesce(_letter_type, ''));
  p_id uuid;
  cat_code text;
  sub_code text;
BEGIN
  SELECT p.id, nullif(upper(trim(p.code)), '')
  INTO p_id, cat_code
  FROM public.letter_gard_categories p
  WHERE p.parent_id IS NULL AND p.active AND lower(p.name) = lower(parent_name)
  LIMIT 1;

  IF cat_code IS NULL THEN
    cat_code := public.letter_gard_code_slug(parent_name, 'GEN');
  END IF;

  IF child_name <> '' THEN
    IF p_id IS NOT NULL THEN
      SELECT nullif(upper(trim(c.code)), '')
      INTO sub_code
      FROM public.letter_gard_categories c
      WHERE c.parent_id = p_id AND c.active AND lower(c.name) = lower(child_name)
      LIMIT 1;
    END IF;
    IF sub_code IS NULL THEN
      sub_code := public.letter_gard_code_slug(child_name, '');
    END IF;
  ELSIF lower(ltype) NOT IN ('', 'letter', 'official letter', 'custom letter', 'general') THEN
    IF p_id IS NOT NULL THEN
      SELECT nullif(upper(trim(c.code)), '')
      INTO sub_code
      FROM public.letter_gard_categories c
      WHERE c.parent_id = p_id AND c.active AND lower(c.name) = lower(ltype)
      LIMIT 1;
    END IF;
    IF sub_code IS NULL THEN
      sub_code := public.letter_gard_code_slug(ltype, '');
    END IF;
  END IF;

  IF coalesce(sub_code, '') <> '' AND sub_code <> cat_code THEN
    RETURN cat_code || '/' || sub_code;
  END IF;
  RETURN cat_code;
END $$;

CREATE OR REPLACE FUNCTION public.letter_gard_act(_id uuid, _action text, _note text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r public.letter_gard_letters;
  y integer;
  n bigint;
  ref_n bigint;
  letter_no text;
  ref_no text;
  ref_scope text;
  s public.letter_gard_settings;
  sig public.letter_gard_signatures;
  contact jsonb;
  seal text;
  issue_dt date;
BEGIN
  IF NOT public.letter_gard_allowed() THEN RAISE EXCEPTION 'Letter Gard access required'; END IF;
  SELECT * INTO r FROM public.letter_gard_letters WHERE id=_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Letter not found'; END IF;
  IF _action='submit' THEN
    IF r.status<>'draft' OR (r.created_by<>auth.uid() AND NOT public.letter_gard_admin()) THEN RAISE EXCEPTION 'Only the creator or Admin can submit a draft'; END IF;
    IF length(trim(r.title))=0 OR length(trim(r.party))=0 OR length(trim(r.content))=0 OR length(trim(r.salutation))=0 OR length(trim(r.closing_text))=0 THEN RAISE EXCEPTION 'Complete the recipient, subject, salutation, body and closing before submission'; END IF;
    UPDATE public.letter_gard_letters SET status='pending',updated_at=now() WHERE id=_id;
    INSERT INTO public.notifications(user_id,kind,title,body,link)
    SELECT ur.user_id,'action','Letter awaiting approval',r.title||' · '||r.party,'/admin#lg-outgoing' FROM public.user_roles ur WHERE ur.role::text='admin';
  ELSIF _action='approve' THEN
    IF NOT public.letter_gard_admin() OR r.status<>'pending' THEN RAISE EXCEPTION 'Only Admin can approve a pending letter'; END IF;
    IF length(trim(r.title))=0 OR length(trim(r.party))=0 OR length(trim(r.content))=0 OR length(trim(r.salutation))=0 OR length(trim(r.closing_text))=0 THEN RAISE EXCEPTION 'Complete the recipient, subject, salutation, body and closing before approval'; END IF;
    SELECT * INTO sig FROM public.letter_gard_signatures WHERE user_id=auth.uid();
    IF NOT FOUND OR (length(trim(sig.signature_text))=0 AND sig.signature_image='') THEN RAISE EXCEPTION 'Add your typed, drawn or uploaded signature before approval'; END IF;
    contact:=public.letter_gard_contact_context();
    issue_dt:=coalesce(nullif(current_setting('riloyd.letter_issue_date',true),'')::date,(now() AT TIME ZONE 'Asia/Kolkata')::date);
    y:=extract(year FROM issue_dt);
    seal:='LG-'||y::text||'-'||upper(substr(md5(r.id::text||auth.uid()::text||clock_timestamp()::text||random()::text),1,12));
    SELECT * INTO s FROM public.letter_gard_settings WHERE id;
    IF NOT FOUND THEN s.org_prefix:='RILOYD'; s.outgoing_code:='OUT'; s.incoming_code:='IN'; s.reference_code:='REF'; END IF;
    INSERT INTO public.letter_gard_counters(year,serial) VALUES(y,1)
      ON CONFLICT(year) DO UPDATE SET serial=letter_gard_counters.serial+1
      RETURNING serial INTO n;
    letter_no:=s.org_prefix||'/'||CASE WHEN r.direction='incoming' THEN s.incoming_code ELSE s.outgoing_code END||'/'||y::text||'/'||lpad(n::text,greatest(6,length(n::text)),'0');
    ref_scope:=public.letter_gard_ref_scope(r.category,r.letter_type);
    INSERT INTO public.letter_gard_reference_counters(year,scope_key,serial) VALUES(y,ref_scope,1)
      ON CONFLICT(year,scope_key) DO UPDATE SET serial=letter_gard_reference_counters.serial+1
      RETURNING serial INTO ref_n;
    ref_no:=s.org_prefix||'/'||s.reference_code||'/'||ref_scope||'/'||y::text||'/'||lpad(ref_n::text,greatest(6,length(ref_n::text)),'0');
    UPDATE public.letter_gard_letters SET
      status='approved',approved_by=auth.uid(),approved_at=now(),letter_number=letter_no,reference_number=ref_no,note=_note,
      verifier_name=contact->>'name',verifier_designation=contact->>'designation',verifier_email=contact->>'email',verifier_phone=contact->>'phone',verifier_signature_text=sig.signature_text,verifier_signature_image=sig.signature_image,verifier_stamp_image=sig.stamp_image,verification_hash=seal,updated_at=now()
    WHERE id=_id;
    IF r.created_by<>auth.uid() THEN INSERT INTO public.notifications(user_id,kind,title,body,link) VALUES(r.created_by,'action','Letter approved and issued',r.title||' · Verification '||seal,'/admin#lg-outgoing'); END IF;
  ELSIF _action IN ('reject','revoke') THEN
    IF NOT public.letter_gard_admin() OR (CASE WHEN _action='reject' THEN r.status<>'pending' ELSE r.status<>'approved' END) THEN RAISE EXCEPTION 'Only Admin can reject pending or revoke approved letters'; END IF;
    IF length(trim(_note))=0 THEN RAISE EXCEPTION 'Enter a reason'; END IF;
    UPDATE public.letter_gard_letters SET status=CASE WHEN _action='reject' THEN 'rejected' ELSE 'revoked' END,note=left(_note,2000),updated_at=now() WHERE id=_id;
    IF _action='reject' AND r.created_by<>auth.uid() THEN INSERT INTO public.notifications(user_id,kind,title,body,link) VALUES(r.created_by,'action','Letter returned for correction',left(_note,1000),'/admin#lg-outgoing'); END IF;
  ELSIF _action='dispatch' THEN
    IF r.direction<>'outgoing' OR r.status<>'approved' OR length(trim(_note))=0 THEN RAISE EXCEPTION 'Only approved outgoing letters can be dispatched; enter the dispatch mode'; END IF;
    UPDATE public.letter_gard_letters SET dispatch_mode=left(_note,150),dispatched_at=now(),updated_at=now() WHERE id=_id;
  ELSE RAISE EXCEPTION 'Invalid action'; END IF;
  INSERT INTO public.letter_gard_events(letter_id,actor,action,note) VALUES(_id,auth.uid(),_action,left(_note,2000));
END $function$;

REVOKE ALL ON FUNCTION public.letter_gard_code_slug(text, text), public.letter_gard_ref_scope(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.letter_gard_code_slug(text, text), public.letter_gard_ref_scope(text, text) TO authenticated, service_role;