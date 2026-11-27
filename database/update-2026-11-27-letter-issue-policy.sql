ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS release_date date, ADD COLUMN IF NOT EXISTS deleted_at timestamptz, ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 1;
CREATE TABLE public.letter_gard_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), letter_id uuid NOT NULL REFERENCES public.letter_gard_letters(id), revision integer NOT NULL, snapshot jsonb NOT NULL, actor uuid NOT NULL, reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.letter_gard_versions TO authenticated;
GRANT ALL ON public.letter_gard_versions TO service_role;
ALTER TABLE public.letter_gard_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY lg_versions_read ON public.letter_gard_versions FOR SELECT TO authenticated USING ((select public.letter_gard_allowed()));
CREATE INDEX lg_versions_letter_idx ON public.letter_gard_versions(letter_id,created_at DESC);
CREATE OR REPLACE FUNCTION public.letter_gard_issue_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE today date := (now() AT TIME ZONE 'Asia/Kolkata')::date; last_date date; requested text;
BEGIN
 IF NEW.status='approved' AND OLD.status IS DISTINCT FROM 'approved' THEN
  IF NOT public.letter_gard_admin() THEN RAISE EXCEPTION 'Only Admin can issue letters'; END IF;
  PERFORM pg_advisory_xact_lock(734921);
  requested:=current_setting('riloyd.letter_issue_date',true);
  NEW.issue_date:=coalesce(nullif(requested,'')::date,today);
  SELECT max(issue_date) INTO last_date FROM public.letter_gard_letters WHERE letter_number IS NOT NULL AND id<>NEW.id;
  IF NEW.issue_date>today OR (last_date IS NOT NULL AND NEW.issue_date<last_date) THEN RAISE EXCEPTION 'Issue date must be between the last issued letter date (%) and today (%)',last_date,today; END IF;
 END IF;
 IF NEW.release_date IS NOT NULL AND NEW.release_date<NEW.issue_date THEN RAISE EXCEPTION 'Release date cannot be before issue date'; END IF;
 IF NEW.deleted_at IS DISTINCT FROM OLD.deleted_at AND NOT public.letter_gard_admin() THEN RAISE EXCEPTION 'Only Admin can delete letters'; END IF;
 IF NEW.status='revoked' AND OLD.status<>'revoked' AND NOT public.letter_gard_admin() THEN RAISE EXCEPTION 'Only Admin can revoke letters'; END IF;
 IF NEW.dispatched_at IS DISTINCT FROM OLD.dispatched_at AND NEW.dispatched_at IS NOT NULL AND NEW.release_date>today THEN RAISE EXCEPTION 'Letter cannot be sent before its release date'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER lg_issue_policy BEFORE UPDATE ON public.letter_gard_letters FOR EACH ROW EXECUTE FUNCTION public.letter_gard_issue_guard();
CREATE OR REPLACE FUNCTION public.letter_gard_approve(_id uuid,_issue_date date DEFAULT NULL,_release_date date DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.letter_gard_admin() THEN RAISE EXCEPTION 'Only Admin can approve letters'; END IF;
 PERFORM pg_advisory_xact_lock(734921);
 PERFORM set_config('riloyd.letter_issue_date',coalesce(_issue_date::text,''),true);
 PERFORM public.letter_gard_act(_id,'approve','');
 UPDATE public.letter_gard_letters SET release_date=coalesce(_release_date,issue_date) WHERE id=_id;
 PERFORM set_config('riloyd.letter_issue_date','',true);
END $$;
CREATE OR REPLACE FUNCTION public.letter_gard_save_document(_id uuid,_data jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE result uuid;
BEGIN
 IF _data->>'category'='HR & Employee Letters' AND NOT public.letter_gard_hr() THEN RAISE EXCEPTION 'HR or Admin access required for employee letters'; END IF;
 IF _data->>'letter_type'='Termination Letter' AND (coalesce(_data->'letter_details'->'templateFields'->>'HR review status','')<>'Reviewed' OR coalesce(_data->'letter_details'->'templateFields'->>'Legal review status','')<>'Reviewed') THEN RAISE EXCEPTION 'Termination requires completed HR and legal review'; END IF;
 result:=public.letter_gard_save(_id,_data || jsonb_build_object('issue_date',coalesce(nullif(_data->>'issue_date',''),(now() AT TIME ZONE 'Asia/Kolkata')::date::text)));
 UPDATE public.letter_gard_letters SET release_date=nullif(_data->>'release_date','')::date WHERE id=result;
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.letter_gard_replace(_id uuid,_data jsonb,_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.letter_gard_letters; sig public.letter_gard_signatures; contact jsonb;
BEGIN
 IF NOT public.letter_gard_admin() THEN RAISE EXCEPTION 'Only Admin can replace letters'; END IF;
 SELECT * INTO r FROM public.letter_gard_letters WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR r.status<>'approved' OR r.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'Approved letter not found'; END IF;
 IF now()>r.approved_at+interval '3 days' THEN RAISE EXCEPTION 'Replacement is allowed only within 3 days of original approval'; END IF;
 IF length(trim(coalesce(_reason,'')))=0 THEN RAISE EXCEPTION 'Enter replacement reason'; END IF;
 IF length(trim(coalesce(_data->>'title','')))=0 OR length(trim(coalesce(_data->>'party','')))=0 OR length(trim(coalesce(_data->>'content','')))=0 OR length(coalesce(_data->>'content',''))>100000 THEN RAISE EXCEPTION 'Complete subject, recipient and content'; END IF;
 IF _data ? 'letter_details' AND (jsonb_typeof(_data->'letter_details')<>'object' OR octet_length((_data->'letter_details')::text)>60000) THEN RAISE EXCEPTION 'Invalid letter details'; END IF;
 SELECT * INTO sig FROM public.letter_gard_signatures WHERE user_id=auth.uid();
 IF NOT FOUND OR (sig.signature_text='' AND sig.signature_image='') THEN RAISE EXCEPTION 'Save your signature before replacing'; END IF;
 contact:=public.letter_gard_contact_context();
 INSERT INTO public.letter_gard_versions(letter_id,revision,snapshot,actor,reason) VALUES(r.id,r.revision,to_jsonb(r),auth.uid(),left(_reason,2000));
 UPDATE public.letter_gard_letters SET title=left(trim(_data->>'title'),250),party=left(trim(_data->>'party'),250),content=_data->>'content',recipient_address=left(coalesce(_data->>'recipient_address',r.recipient_address),2000),salutation=left(coalesce(nullif(_data->>'salutation',''),r.salutation),250),closing_text=left(coalesce(nullif(_data->>'closing_text',''),r.closing_text),250),cc=left(coalesce(_data->>'cc',r.cc),1000),enclosures=left(coalesce(_data->>'enclosures',r.enclosures),1000),letter_details=coalesce(_data->'letter_details',r.letter_details),release_date=coalesce(nullif(_data->>'release_date','')::date,r.release_date),revision=r.revision+1,note=left(_reason,2000),updated_at=now(),verifier_name=contact->>'name',verifier_designation=contact->>'designation',verifier_email=contact->>'email',verifier_phone=contact->>'phone',verifier_signature_text=sig.signature_text,verifier_signature_image=sig.signature_image,verifier_stamp_image=sig.stamp_image,verification_hash='LG-REV-'||upper(substr(md5(random()::text||clock_timestamp()::text),1,12)) WHERE id=_id;
 INSERT INTO public.letter_gard_events(letter_id,actor,action,note) VALUES(_id,auth.uid(),'replaced',left(_reason,2000));
END $$;
CREATE OR REPLACE FUNCTION public.letter_gard_delete(_id uuid,_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.letter_gard_letters;
BEGIN
 IF NOT public.letter_gard_admin() THEN RAISE EXCEPTION 'Only Admin can delete letters'; END IF;
 IF length(trim(coalesce(_reason,'')))=0 THEN RAISE EXCEPTION 'Enter deletion reason'; END IF;
 SELECT * INTO r FROM public.letter_gard_letters WHERE id=_id AND deleted_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Letter not found'; END IF;
 INSERT INTO public.letter_gard_versions(letter_id,revision,snapshot,actor,reason) VALUES(_id,r.revision,to_jsonb(r),auth.uid(),left(_reason,2000));
 UPDATE public.letter_gard_letters SET deleted_at=now(),status=CASE WHEN status='approved' THEN 'revoked' ELSE status END,note=left(_reason,2000),updated_at=now() WHERE id=_id;
 INSERT INTO public.letter_gard_events(letter_id,actor,action,note) VALUES(_id,auth.uid(),'deleted',left(_reason,2000));
END $$;
CREATE OR REPLACE FUNCTION public.letter_gard_company_save(_data jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.letter_gard_admin() THEN RAISE EXCEPTION 'Only Admin can change company details'; END IF;
 IF length(trim(coalesce(_data->>'organisation_name','')))<2 THEN RAISE EXCEPTION 'Enter company name'; END IF;
 INSERT INTO public.letter_gard_settings(id,organisation_name,office_address,website,contact_email,contact_phone) VALUES(true,left(_data->>'organisation_name',200),left(coalesce(_data->>'office_address',''),1000),left(coalesce(_data->>'website',''),250),left(coalesce(_data->>'contact_email',''),250),left(coalesce(_data->>'contact_phone',''),60)) ON CONFLICT(id) DO UPDATE SET organisation_name=excluded.organisation_name,office_address=excluded.office_address,website=excluded.website,contact_email=excluded.contact_email,contact_phone=excluded.contact_phone,updated_at=now();
END $$;
REVOKE ALL ON FUNCTION public.letter_gard_approve(uuid,date,date),public.letter_gard_save_document(uuid,jsonb),public.letter_gard_replace(uuid,jsonb,text),public.letter_gard_delete(uuid,text),public.letter_gard_company_save(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.letter_gard_approve(uuid,date,date),public.letter_gard_save_document(uuid,jsonb),public.letter_gard_replace(uuid,jsonb,text),public.letter_gard_delete(uuid,text),public.letter_gard_company_save(jsonb) TO authenticated,service_role;
