-- Letterhead-ready correspondence, signed Admin issue and reusable personal signatures.
-- Additive only: existing letters, numbers, access and audit events are preserved.

ALTER TABLE public.letter_gard_access
  ADD COLUMN IF NOT EXISTS layout_options boolean NOT NULL DEFAULT false;

ALTER TABLE public.letter_gard_letters
  ADD COLUMN IF NOT EXISTS recipient_address text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS salutation text NOT NULL DEFAULT 'Dear Sir/Madam,',
  ADD COLUMN IF NOT EXISTS closing_text text NOT NULL DEFAULT 'Thanking you,',
  ADD COLUMN IF NOT EXISTS cc text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS enclosures text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS creator_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS creator_designation text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS creator_email text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS creator_phone text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS verifier_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS verifier_designation text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS verifier_email text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS verifier_phone text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS verifier_signature_text text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS verifier_signature_image text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS verifier_stamp_image text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS verification_hash text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.letter_gard_signatures (
  user_id uuid PRIMARY KEY,
  signature_text text NOT NULL DEFAULT '',
  signature_image text NOT NULL DEFAULT '',
  stamp_image text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.letter_gard_signatures TO authenticated;
GRANT ALL ON public.letter_gard_signatures TO service_role;
ALTER TABLE public.letter_gard_signatures ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lg_signatures_read_own ON public.letter_gard_signatures;
CREATE POLICY lg_signatures_read_own ON public.letter_gard_signatures
  FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.letter_gard_contact_context()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE
  uid uuid := auth.uid();
  v_name text;
  v_designation text;
  v_email text;
  v_phone text;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT
    left(coalesce(nullif(sp.full_name,''),nullif(u.raw_user_meta_data->>'full_name',''),split_part(coalesce(u.email,''),'@',1),'Team member'),120),
    left(coalesce(nullif(sp.headline,''),(SELECT nullif(ds.level,'') FROM public.department_staff ds WHERE ds.user_id=uid AND ds.active ORDER BY ds.department LIMIT 1),(SELECT nullif(ds.department,'') FROM public.department_staff ds WHERE ds.user_id=uid AND ds.active ORDER BY ds.department LIMIT 1),'Team member'),120),
    left(coalesce(u.email,'info@navvkhushbharat.org'),250),
    left(coalesce(nullif(sp.work_phone,''),nullif(sp.personal_phone,''),'8292548903'),60)
  INTO v_name,v_designation,v_email,v_phone
  FROM auth.users u
  LEFT JOIN public.staff_profiles sp ON sp.user_id=u.id
  WHERE u.id=uid;
  RETURN jsonb_build_object(
    'user_id',uid,
    'name',coalesce(v_name,'Team member'),
    'designation',coalesce(v_designation,'Team member'),
    'email',coalesce(v_email,'info@navvkhushbharat.org'),
    'phone',coalesce(v_phone,'8292548903')
  );
END $$;

CREATE OR REPLACE FUNCTION public.letter_gard_signature_save(_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  uid uuid := auth.uid();
  v_text text := left(btrim(coalesce(_data->>'signature_text','')),120);
  v_image text := coalesce(_data->>'signature_image','');
  v_stamp text := coalesce(_data->>'stamp_image','');
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF octet_length(v_image)>900000 OR octet_length(v_stamp)>900000 THEN RAISE EXCEPTION 'Signature or stamp image is too large'; END IF;
  IF v_image<>'' AND v_image !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$' THEN RAISE EXCEPTION 'Invalid signature image'; END IF;
  IF v_stamp<>'' AND v_stamp !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$' THEN RAISE EXCEPTION 'Invalid stamp image'; END IF;
  INSERT INTO public.letter_gard_signatures(user_id,signature_text,signature_image,stamp_image,updated_at)
  VALUES(uid,v_text,v_image,v_stamp,now())
  ON CONFLICT(user_id) DO UPDATE SET signature_text=excluded.signature_text,signature_image=excluded.signature_image,stamp_image=excluded.stamp_image,updated_at=now();
  RETURN (SELECT to_jsonb(s) FROM public.letter_gard_signatures s WHERE s.user_id=uid);
END $$;

CREATE OR REPLACE FUNCTION public.letter_gard_layout_access(_user_id uuid, _enabled boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.letter_gard_admin() THEN RAISE EXCEPTION 'Only Admin can manage PDF layout access'; END IF;
  UPDATE public.letter_gard_access SET layout_options=_enabled WHERE user_id=_user_id AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Active Letter Gard staff access not found'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.letter_gard_workspace() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  a boolean:=public.letter_gard_admin();
  ok boolean:=public.letter_gard_allowed();
  layout boolean:=false;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF NOT ok THEN RETURN jsonb_build_object('allowed',false,'admin',false,'letters','[]'::jsonb,'access','[]'::jsonb); END IF;
  layout:=a OR EXISTS(SELECT 1 FROM public.letter_gard_access x WHERE x.user_id=auth.uid() AND x.active AND x.layout_options);
  RETURN jsonb_build_object(
    'allowed',true,'admin',a,'hr',public.letter_gard_hr(),'user_id',auth.uid(),
    'can_choose_letterhead',layout,
    'current_user',public.letter_gard_contact_context(),
    'signature',coalesce((SELECT to_jsonb(s) FROM public.letter_gard_signatures s WHERE s.user_id=auth.uid()),'null'::jsonb),
    'letters',coalesce((SELECT jsonb_agg(t ORDER BY t.created_at DESC) FROM public.letter_gard_letters t),'[]'::jsonb),
    'access',CASE WHEN a THEN coalesce((SELECT jsonb_agg(jsonb_build_object('user_id',x.user_id,'full_name',coalesce(u.raw_user_meta_data->>'full_name',u.email),'email',u.email,'layout_options',x.layout_options)) FROM public.letter_gard_access x JOIN auth.users u ON u.id=x.user_id WHERE x.active),'[]'::jsonb) ELSE '[]'::jsonb END
  );
END $$;

CREATE OR REPLACE FUNCTION public.letter_gard_save(_id uuid, _data jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  r public.letter_gard_letters;
  result uuid;
  contact jsonb;
  previous_status text;
BEGIN
  IF NOT public.letter_gard_allowed() THEN RAISE EXCEPTION 'Letter Gard access required'; END IF;
  IF length(trim(coalesce(_data->>'title','')))=0 OR length(coalesce(_data->>'title',''))>250 OR length(trim(coalesce(_data->>'party','')))=0 OR length(coalesce(_data->>'content','')) NOT BETWEEN 1 AND 100000 THEN RAISE EXCEPTION 'Complete subject, recipient/sender and letter content'; END IF;
  IF _data->>'direction' NOT IN ('incoming','outgoing') THEN RAISE EXCEPTION 'Invalid direction'; END IF;
  IF _data ? 'offer_snapshot' AND _data->'offer_snapshot'<>'null'::jsonb THEN
    IF NOT public.letter_gard_hr() THEN RAISE EXCEPTION 'HR or Admin required for offer letters'; END IF;
    IF _data->>'direction'<>'outgoing' OR coalesce(_data->'offer_snapshot'->>'template_id','') NOT IN ('provisional-bde','sales-bde','social-media-manager') OR jsonb_typeof(_data->'offer_snapshot'->'form') IS DISTINCT FROM 'object' OR jsonb_typeof(_data->'offer_snapshot'->'gross') IS DISTINCT FROM 'number' OR (_data->'offer_snapshot'->>'gross')::numeric NOT BETWEEN 0 AND 10000000 OR length(trim(coalesce(_data->'offer_snapshot'->'form'->>'name','')))=0 THEN RAISE EXCEPTION 'Invalid offer snapshot'; END IF;
    IF octet_length((_data->'offer_snapshot')::text)>50000 OR trim(_data->'offer_snapshot'->'form'->>'name') IS DISTINCT FROM trim(_data->>'party') THEN RAISE EXCEPTION 'Offer name must match its recipient'; END IF;
  END IF;
  contact:=public.letter_gard_contact_context();
  IF _id IS NOT NULL THEN
    SELECT * INTO r FROM public.letter_gard_letters WHERE id=_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Letter not found'; END IF;
    IF r.status NOT IN ('draft','rejected') OR (r.created_by<>auth.uid() AND NOT public.letter_gard_admin()) THEN RAISE EXCEPTION 'Only the creator or Admin can edit an unissued letter'; END IF;
    previous_status:=r.status;
    UPDATE public.letter_gard_letters SET
      title=trim(_data->>'title'),direction=_data->>'direction',category=coalesce(_data->>'category','General'),letter_type=coalesce(_data->>'letter_type','Letter'),party=trim(_data->>'party'),department=coalesce(_data->>'department',''),issue_date=(_data->>'issue_date')::date,received_date=nullif(_data->>'received_date','')::date,external_reference=coalesce(_data->>'external_reference',''),content=_data->>'content',valid_until=nullif(_data->>'valid_until','')::date,
      recipient_address=left(coalesce(_data->>'recipient_address',''),2000),salutation=left(coalesce(nullif(_data->>'salutation',''),'Dear Sir/Madam,'),250),closing_text=left(coalesce(nullif(_data->>'closing_text',''),'Thanking you,'),250),cc=left(coalesce(_data->>'cc',''),1000),enclosures=left(coalesce(_data->>'enclosures',''),1000),
      status='draft',note='',offer_snapshot=_data->'offer_snapshot'
    WHERE id=_id RETURNING id INTO result;
  ELSE
    INSERT INTO public.letter_gard_letters(
      direction,title,category,letter_type,party,department,issue_date,received_date,external_reference,content,valid_until,created_by,offer_snapshot,
      recipient_address,salutation,closing_text,cc,enclosures,creator_name,creator_designation,creator_email,creator_phone
    ) VALUES(
      _data->>'direction',trim(_data->>'title'),coalesce(_data->>'category','General'),coalesce(_data->>'letter_type','Letter'),trim(_data->>'party'),coalesce(_data->>'department',''),(_data->>'issue_date')::date,nullif(_data->>'received_date','')::date,coalesce(_data->>'external_reference',''),_data->>'content',nullif(_data->>'valid_until','')::date,auth.uid(),_data->'offer_snapshot',
      left(coalesce(_data->>'recipient_address',''),2000),left(coalesce(nullif(_data->>'salutation',''),'Dear Sir/Madam,'),250),left(coalesce(nullif(_data->>'closing_text',''),'Thanking you,'),250),left(coalesce(_data->>'cc',''),1000),left(coalesce(_data->>'enclosures',''),1000),contact->>'name',contact->>'designation',contact->>'email',contact->>'phone'
    ) RETURNING id INTO result;
  END IF;
  INSERT INTO public.letter_gard_events(letter_id,actor,action,note) VALUES(result,auth.uid(),CASE WHEN _id IS NULL THEN 'created' WHEN previous_status='rejected' THEN 'corrected_after_rejection' ELSE 'edited' END,'');
  RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.letter_gard_act(_id uuid, _action text, _note text DEFAULT '') RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  r public.letter_gard_letters;
  y integer;
  n bigint;
  suffix text;
  s public.letter_gard_settings;
  cat text;
  sig public.letter_gard_signatures;
  contact jsonb;
  seal text;
BEGIN
  IF NOT public.letter_gard_allowed() THEN RAISE EXCEPTION 'Letter Gard access required'; END IF;
  SELECT * INTO r FROM public.letter_gard_letters WHERE id=_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Letter not found'; END IF;
  IF _action='submit' THEN
    IF r.status<>'draft' OR (r.created_by<>auth.uid() AND NOT public.letter_gard_admin()) THEN RAISE EXCEPTION 'Only the creator or Admin can submit a draft'; END IF;
    IF length(trim(r.title))=0 OR length(trim(r.party))=0 OR length(trim(r.content))=0 OR length(trim(r.salutation))=0 OR length(trim(r.closing_text))=0 THEN RAISE EXCEPTION 'Complete the recipient, subject, salutation, body and closing before submission'; END IF;
    UPDATE public.letter_gard_letters SET status='pending' WHERE id=_id;
  ELSIF _action='approve' THEN
    IF NOT public.letter_gard_admin() OR r.status<>'pending' THEN RAISE EXCEPTION 'Only Admin can approve a pending letter'; END IF;
    IF length(trim(r.title))=0 OR length(trim(r.party))=0 OR length(trim(r.content))=0 OR length(trim(r.salutation))=0 OR length(trim(r.closing_text))=0 THEN RAISE EXCEPTION 'Complete the recipient, subject, salutation, body and closing before approval'; END IF;
    SELECT * INTO sig FROM public.letter_gard_signatures WHERE user_id=auth.uid();
    IF NOT FOUND OR (length(trim(sig.signature_text))=0 AND sig.signature_image='') THEN RAISE EXCEPTION 'Add your typed, drawn or uploaded signature before approval'; END IF;
    contact:=public.letter_gard_contact_context();
    seal:='LG-'||extract(year FROM now() AT TIME ZONE 'Asia/Kolkata')||'-'||upper(substr(md5(r.id::text||auth.uid()::text||clock_timestamp()::text||random()::text),1,12));
    SELECT * INTO s FROM public.letter_gard_settings WHERE id;
    IF NOT FOUND THEN s.org_prefix:='RILOYD'; s.outgoing_code:='OUT'; s.incoming_code:='IN'; s.reference_code:='REF'; END IF;
    SELECT nullif(concat_ws('/',nullif(p.code,''),nullif(c.code,'')),'') INTO cat
    FROM public.letter_gard_categories p
    LEFT JOIN public.letter_gard_categories c ON c.parent_id=p.id AND c.active AND lower(c.name)=lower(split_part(r.category,' / ',2))
    WHERE p.parent_id IS NULL AND p.active AND lower(p.name)=lower(split_part(r.category,' / ',1)) LIMIT 1;
    y:=extract(year FROM now() AT TIME ZONE 'Asia/Kolkata');
    INSERT INTO public.letter_gard_counters(year,serial) VALUES(y,1) ON CONFLICT(year) DO UPDATE SET serial=letter_gard_counters.serial+1 RETURNING serial INTO n;
    suffix:=coalesce(cat||'/','')||y::text||'/'||lpad(n::text,greatest(6,length(n::text)),'0');
    UPDATE public.letter_gard_letters SET
      status='approved',approved_by=auth.uid(),approved_at=now(),letter_number=s.org_prefix||'/'||CASE WHEN r.direction='incoming' THEN s.incoming_code ELSE s.outgoing_code END||'/'||suffix,reference_number=s.org_prefix||'/'||s.reference_code||'/'||suffix,note=_note,
      verifier_name=contact->>'name',verifier_designation=contact->>'designation',verifier_email=contact->>'email',verifier_phone=contact->>'phone',verifier_signature_text=sig.signature_text,verifier_signature_image=sig.signature_image,verifier_stamp_image=sig.stamp_image,verification_hash=seal
    WHERE id=_id;
  ELSIF _action IN ('reject','revoke') THEN
    IF NOT public.letter_gard_admin() OR (CASE WHEN _action='reject' THEN r.status<>'pending' ELSE r.status<>'approved' END) THEN RAISE EXCEPTION 'Only Admin can reject pending or revoke approved letters'; END IF;
    IF length(trim(_note))=0 THEN RAISE EXCEPTION 'Enter a reason'; END IF;
    UPDATE public.letter_gard_letters SET status=CASE WHEN _action='reject' THEN 'rejected' ELSE 'revoked' END,note=left(_note,2000) WHERE id=_id;
  ELSIF _action='dispatch' THEN
    IF r.direction<>'outgoing' OR r.status<>'approved' OR length(trim(_note))=0 THEN RAISE EXCEPTION 'Only approved outgoing letters can be dispatched; enter the dispatch mode'; END IF;
    UPDATE public.letter_gard_letters SET dispatch_mode=left(_note,150),dispatched_at=now() WHERE id=_id;
  ELSE RAISE EXCEPTION 'Invalid action'; END IF;
  INSERT INTO public.letter_gard_events(letter_id,actor,action,note) VALUES(_id,auth.uid(),_action,left(_note,2000));
END $$;

CREATE OR REPLACE FUNCTION public.valuation_report_verify(_report_id uuid, _role text, _decision text, _verified_valuation numeric, _signer_name text, _designation text, _remarks text DEFAULT '', _signature_text text DEFAULT '', _signature_image text DEFAULT '')
RETURNS public.startup_valuation_reports LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  uid uuid := auth.uid();
  rec public.startup_valuation_reports;
  clean_role text := lower(btrim(coalesce(_role,'')));
  clean_decision text := lower(btrim(coalesce(_decision,'')));
  clean_name text := left(btrim(coalesce(_signer_name,'')),120);
  clean_desig text := left(btrim(coalesce(_designation,'')),120);
  clean_sig_text text := left(btrim(coalesce(_signature_text,'')),120);
  clean_sig_img text := coalesce(_signature_image,'');
  seal text;
  stamp jsonb;
  next_status text;
  contact jsonb;
  saved_sig public.letter_gard_signatures;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  IF clean_role NOT IN ('rm','jury','admin') THEN RAISE EXCEPTION 'Invalid verifier role'; END IF;
  IF clean_decision NOT IN ('verified','revision_requested','rejected') THEN RAISE EXCEPTION 'Invalid verification decision'; END IF;
  IF length(clean_name)<2 THEN RAISE EXCEPTION 'Enter the verifier full name for the signature'; END IF;
  IF length(clean_sig_img)>160000 THEN RAISE EXCEPTION 'Signature image is too large'; END IF;
  IF clean_sig_img<>'' AND left(clean_sig_img,22)<>'data:image/png;base64,' THEN RAISE EXCEPTION 'Invalid signature image format'; END IF;
  IF clean_decision='verified' AND (_verified_valuation IS NULL OR _verified_valuation<=0) THEN RAISE EXCEPTION 'Enter a positive verified valuation amount'; END IF;
  IF clean_role='admin' AND NOT public.has_role(uid,'admin'::public.app_role) THEN RAISE EXCEPTION 'Administrator role required to sign as Admin'; END IF;
  IF clean_role='jury' AND NOT (public.venture_is_juror() OR public.has_role(uid,'admin'::public.app_role)) THEN RAISE EXCEPTION 'Active Jury member role required to sign as Jury'; END IF;
  IF clean_role='rm' AND NOT (public.is_active_rm_or_admin() OR public.venture_is_desk()) THEN RAISE EXCEPTION 'Active RM or Ventures desk access required to sign as RM'; END IF;
  SELECT * INTO rec FROM public.startup_valuation_reports WHERE id=_report_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Valuation report not found'; END IF;
  contact:=public.letter_gard_contact_context();
  SELECT * INTO saved_sig FROM public.letter_gard_signatures WHERE user_id=uid;
  seal:='SIG-'||upper(clean_role)||'-'||upper(substr(md5(rec.id::text||uid::text||now()::text),1,8));
  stamp:=jsonb_build_object(
    'role',clean_role,'user_id',uid,'signer_name',clean_name,
    'designation',CASE WHEN clean_desig<>'' THEN clean_desig ELSE upper(clean_role)||' Verifier' END,
    'decision',clean_decision,'verified_valuation',coalesce(_verified_valuation,rec.calculated_valuation),
    'remarks',left(btrim(coalesce(_remarks,'')),1000),
    'signature_text',CASE WHEN clean_sig_text<>'' THEN clean_sig_text ELSE clean_name END,
    'signature_image',clean_sig_img,'stamp_image',coalesce(saved_sig.stamp_image,''),
    'email',contact->>'email','phone',contact->>'phone',
    'signed_at',to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),'verification_hash',seal
  );
  next_status:=clean_decision;
  PERFORM set_config('riloyd.val_verify_ctx','1',true);
  UPDATE public.startup_valuation_reports SET status=next_status,verified_valuation=CASE WHEN clean_decision='verified' THEN _verified_valuation ELSE verified_valuation END,verifier_notes=left(btrim(coalesce(_remarks,'')),1000),signatures=coalesce(signatures,'[]'::jsonb)||jsonb_build_array(stamp),verified_at=CASE WHEN clean_decision='verified' THEN now() ELSE verified_at END,verified_by=CASE WHEN clean_decision='verified' THEN uid ELSE verified_by END,updated_at=now() WHERE id=_report_id RETURNING * INTO rec;
  IF rec.owner_user_id IS NOT NULL AND rec.owner_user_id<>uid THEN
    INSERT INTO public.notifications(user_id,kind,title,body,link) VALUES(rec.owner_user_id,'action','Valuation '||replace(clean_decision,'_',' ')||' · '||rec.report_code,clean_name||' ('||upper(clean_role)||') recorded '||replace(clean_decision,'_',' ')||'. Seal: '||seal,'/client-portal#sf-valuation-calc');
  END IF;
  RETURN rec;
END $$;

REVOKE ALL ON FUNCTION public.letter_gard_contact_context(),public.letter_gard_signature_save(jsonb),public.letter_gard_layout_access(uuid,boolean),public.letter_gard_workspace(),public.letter_gard_save(uuid,jsonb),public.letter_gard_act(uuid,text,text),public.valuation_report_verify(uuid,text,text,numeric,text,text,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.letter_gard_contact_context(),public.letter_gard_signature_save(jsonb),public.letter_gard_workspace(),public.letter_gard_save(uuid,jsonb),public.letter_gard_act(uuid,text,text),public.valuation_report_verify(uuid,text,text,numeric,text,text,text,text,text) TO authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.letter_gard_layout_access(uuid,boolean) TO authenticated,service_role;
