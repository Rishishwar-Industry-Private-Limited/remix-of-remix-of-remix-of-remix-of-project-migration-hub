CREATE TABLE IF NOT EXISTS public.letter_gard_series_counters (
  series text NOT NULL CHECK (series IN ('RIPL','RBRD')),
  fy text NOT NULL,
  serial bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (series, fy)
);
GRANT SELECT ON public.letter_gard_series_counters TO authenticated;
GRANT ALL ON public.letter_gard_series_counters TO service_role;
ALTER TABLE public.letter_gard_series_counters ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lg_series_counters_read ON public.letter_gard_series_counters;
CREATE POLICY lg_series_counters_read ON public.letter_gard_series_counters FOR SELECT TO authenticated USING (public.letter_gard_allowed());

CREATE OR REPLACE FUNCTION public.letter_gard_fixed_code(_v text, _len int)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT rpad(left(upper(regexp_replace(coalesce(_v,''),'[^A-Za-z0-9]+','','g')),_len),_len,'X')
$$;

CREATE OR REPLACE FUNCTION public.letter_gard_dept_code(_department text, _category text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE src text := nullif(trim(coalesce(_department,'')),''); s text;
BEGIN
  IF src IS NULL THEN src := trim(split_part(coalesce(_category,''),' / ',1)); END IF;
  s := public.letter_gard_code_slug(src,'GEN');
  RETURN CASE s WHEN 'HR' THEN 'HRD' WHEN 'ADMIN' THEN 'ADM' WHEN 'LEGAL' THEN 'LEG' WHEN 'GEN' THEN 'GEN' ELSE public.letter_gard_fixed_code(s,3) END;
END $$;

CREATE OR REPLACE FUNCTION public.letter_gard_ref_parts(_department text, _category text, _letter_type text, _document_type text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE child text := trim(split_part(coalesce(_category,''),' / ',2)); lt text := trim(coalesce(_letter_type,'')); c text;
BEGIN
  IF child <> '' THEN c := public.letter_gard_code_slug(child,'GENL');
  ELSIF lower(lt) NOT IN ('','letter','official letter','custom letter','general') THEN c := public.letter_gard_code_slug(lt,'GENL');
  ELSE c := public.letter_gard_code_slug(split_part(coalesce(_category,''),' / ',1),'GENL'); END IF;
  RETURN public.letter_gard_dept_code(_department,_category)||'|'||public.letter_gard_fixed_code(c,4)||'|'||public.letter_gard_fixed_code(coalesce(nullif(trim(_document_type),''),'Letter'),1);
END $$;

CREATE OR REPLACE FUNCTION public.letter_gard_act(_id uuid, _action text, _note text DEFAULT ''::text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  r public.letter_gard_letters; y integer; fy text; series text; parts text[];
  n bigint; ref_n bigint; letter_no text; ref_no text;
  sig public.letter_gard_signatures; contact jsonb; seal text; issue_dt date;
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
    y:=extract(year FROM issue_dt)::int - CASE WHEN extract(month FROM issue_dt)<4 THEN 1 ELSE 0 END;
    fy:=y::text||'-'||lpad(((y+1)%100)::text,2,'0');
    series:=CASE WHEN upper(coalesce(r.letter_details->>'numberSeries',''))='RBRD' THEN 'RBRD' ELSE 'RIPL' END;
    seal:='LG-'||y::text||'-'||upper(substr(md5(r.id::text||auth.uid()::text||clock_timestamp()::text||random()::text),1,12));
    INSERT INTO public.letter_gard_series_counters(series,fy,serial) VALUES(series,fy,1)
      ON CONFLICT(series,fy) DO UPDATE SET serial=letter_gard_series_counters.serial+1 RETURNING serial INTO n;
    letter_no:=series||'/'||fy||'/'||lpad(n::text,greatest(6,length(n::text)),'0');
    parts:=string_to_array(public.letter_gard_ref_parts(r.department,r.category,r.letter_type,r.letter_details->>'documentType'),'|');
    INSERT INTO public.letter_gard_reference_counters(year,scope_key,serial) VALUES(y,'FY:'||array_to_string(parts,'/'),1)
      ON CONFLICT(year,scope_key) DO UPDATE SET serial=letter_gard_reference_counters.serial+1 RETURNING serial INTO ref_n;
    ref_no:=parts[1]||'/'||fy||'/'||parts[2]||'/'||parts[3]||'/'||lpad(ref_n::text,greatest(6,length(ref_n::text)),'0');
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