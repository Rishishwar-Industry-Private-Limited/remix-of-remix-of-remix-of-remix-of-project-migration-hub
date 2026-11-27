ALTER TABLE public.letter_gard_series_counters DROP CONSTRAINT IF EXISTS letter_gard_series_counters_series_check;
ALTER TABLE public.letter_gard_series_counters ADD CONSTRAINT letter_gard_series_counters_series_check CHECK (series IN ('RIPL','RBRD','RCV/RIPL','RCV/RBRD'));

CREATE OR REPLACE FUNCTION public.letter_gard_act(_id uuid, _action text, _note text DEFAULT ''::text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  pfx text; ckey text;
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
    pfx:=CASE WHEN r.direction='incoming' THEN 'RCV/' ELSE '' END;
    ckey:=pfx||series;
    seal:='LG-'||y::text||'-'||upper(substr(md5(r.id::text||auth.uid()::text||clock_timestamp()::text||random()::text),1,12));
    INSERT INTO public.letter_gard_series_counters(series,fy,serial) VALUES(ckey,fy,1)
      ON CONFLICT(series,fy) DO UPDATE SET serial=letter_gard_series_counters.serial+1 RETURNING serial INTO n;
    letter_no:=pfx||series||'/'||fy||'/'||lpad(n::text,greatest(6,length(n::text)),'0');
    parts:=string_to_array(public.letter_gard_ref_parts(r.department,r.category,r.letter_type,r.letter_details->>'documentType'),'|');
    INSERT INTO public.letter_gard_reference_counters(year,scope_key,serial) VALUES(y,'FY:'||pfx||array_to_string(parts,'/'),1)
      ON CONFLICT(year,scope_key) DO UPDATE SET serial=letter_gard_reference_counters.serial+1 RETURNING serial INTO ref_n;
    ref_no:=pfx||parts[1]||'/'||fy||'/'||parts[2]||'/'||parts[3]||'/'||lpad(ref_n::text,greatest(6,length(ref_n::text)),'0');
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