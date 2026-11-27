-- Additive Letter Gard setup. No existing app records are changed or deleted.
BEGIN;
CREATE TABLE IF NOT EXISTS public.letter_gard_access (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id), granted_by uuid REFERENCES auth.users(id), active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.letter_gard_access TO authenticated;
GRANT ALL ON public.letter_gard_access TO service_role;
ALTER TABLE public.letter_gard_access ENABLE ROW LEVEL SECURITY;
CREATE TABLE IF NOT EXISTS public.letter_gard_counters (year integer PRIMARY KEY, serial bigint NOT NULL DEFAULT 0);
GRANT ALL ON public.letter_gard_counters TO service_role;
ALTER TABLE public.letter_gard_counters ENABLE ROW LEVEL SECURITY;
CREATE TABLE IF NOT EXISTS public.letter_gard_letters (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), direction text NOT NULL CHECK(direction IN ('incoming','outgoing')),
 title text NOT NULL CHECK(length(title) BETWEEN 1 AND 250), category text NOT NULL, letter_type text NOT NULL,
 party text NOT NULL, department text NOT NULL DEFAULT '', issue_date date NOT NULL, received_date date,
 external_reference text NOT NULL DEFAULT '', content text NOT NULL CHECK(length(content) BETWEEN 1 AND 100000),
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','pending','approved','rejected','revoked')),
 letter_number text UNIQUE, reference_number text UNIQUE, created_by uuid NOT NULL REFERENCES auth.users(id),
 approved_by uuid REFERENCES auth.users(id), approved_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
 note text NOT NULL DEFAULT '', dispatch_mode text NOT NULL DEFAULT '', dispatched_at timestamptz, valid_until date,
 CHECK((letter_number IS NULL AND reference_number IS NULL AND approved_at IS NULL AND approved_by IS NULL AND status IN ('draft','pending','rejected')) OR
 (letter_number IS NOT NULL AND reference_number IS NOT NULL AND approved_at IS NOT NULL AND approved_by IS NOT NULL AND status IN ('approved','revoked')))
);
GRANT SELECT ON public.letter_gard_letters TO authenticated;
GRANT ALL ON public.letter_gard_letters TO service_role;
ALTER TABLE public.letter_gard_letters ENABLE ROW LEVEL SECURITY;
CREATE TABLE IF NOT EXISTS public.letter_gard_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), letter_id uuid NOT NULL REFERENCES public.letter_gard_letters(id),
 actor uuid NOT NULL REFERENCES auth.users(id), action text NOT NULL, note text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.letter_gard_events TO authenticated;
GRANT ALL ON public.letter_gard_events TO service_role;
ALTER TABLE public.letter_gard_events ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.letter_gard_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND role::text='admin');
$$;
CREATE OR REPLACE FUNCTION public.letter_gard_allowed() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND (public.letter_gard_admin() OR EXISTS(SELECT 1 FROM public.department_staff WHERE user_id=auth.uid() AND active AND department IN ('hr','accounts','finance')) OR EXISTS(SELECT 1 FROM public.letter_gard_access WHERE user_id=auth.uid() AND active));
$$;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS offer_snapshot jsonb;
CREATE OR REPLACE FUNCTION public.letter_gard_hr() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.letter_gard_admin() OR EXISTS(SELECT 1 FROM public.department_staff WHERE user_id=auth.uid() AND active AND department='hr');
$$;
DROP POLICY IF EXISTS lg_access_read ON public.letter_gard_access;
CREATE POLICY lg_access_read ON public.letter_gard_access FOR SELECT TO authenticated USING(public.letter_gard_admin() OR user_id=auth.uid());
DROP POLICY IF EXISTS lg_letters_read ON public.letter_gard_letters;
CREATE POLICY lg_letters_read ON public.letter_gard_letters FOR SELECT TO authenticated USING(public.letter_gard_allowed());
DROP POLICY IF EXISTS lg_events_read ON public.letter_gard_events;
CREATE POLICY lg_events_read ON public.letter_gard_events FOR SELECT TO authenticated USING(public.letter_gard_allowed());
CREATE OR REPLACE FUNCTION public.letter_gard_workspace() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a boolean:=public.letter_gard_admin(); ok boolean:=public.letter_gard_allowed();
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
 IF NOT ok THEN RETURN jsonb_build_object('allowed',false,'admin',false,'letters','[]'::jsonb,'access','[]'::jsonb); END IF;
 RETURN jsonb_build_object('allowed',true,'admin',a,'hr',public.letter_gard_hr(),'user_id',auth.uid(),'letters',coalesce((SELECT jsonb_agg(t ORDER BY t.created_at DESC) FROM public.letter_gard_letters t),'[]'::jsonb),
 'access',CASE WHEN a THEN coalesce((SELECT jsonb_agg(jsonb_build_object('user_id',x.user_id,'full_name',coalesce(u.raw_user_meta_data->>'full_name',u.email),'email',u.email)) FROM public.letter_gard_access x JOIN auth.users u ON u.id=x.user_id WHERE x.active),'[]'::jsonb) ELSE '[]'::jsonb END);
END $$;
CREATE OR REPLACE FUNCTION public.letter_gard_save(_id uuid, _data jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.letter_gard_letters; result uuid;
BEGIN
 IF NOT public.letter_gard_allowed() THEN RAISE EXCEPTION 'Letter Gard access required'; END IF;
 IF length(trim(coalesce(_data->>'title','')))=0 OR length(coalesce(_data->>'title',''))>250 OR length(trim(coalesce(_data->>'party','')))=0 OR length(coalesce(_data->>'content','')) NOT BETWEEN 1 AND 100000 THEN RAISE EXCEPTION 'Complete subject, recipient/sender and letter content'; END IF;
 IF _data->>'direction' NOT IN ('incoming','outgoing') THEN RAISE EXCEPTION 'Invalid direction'; END IF;
 IF _data ? 'offer_snapshot' AND _data->'offer_snapshot'<>'null'::jsonb THEN
  IF NOT public.letter_gard_hr() THEN RAISE EXCEPTION 'HR or Admin required for offer letters'; END IF;
  IF _data->>'direction'<>'outgoing' OR coalesce(_data->'offer_snapshot'->>'template_id','') NOT IN ('provisional-bde','sales-bde','social-media-manager') OR jsonb_typeof(_data->'offer_snapshot'->'form') IS DISTINCT FROM 'object' OR jsonb_typeof(_data->'offer_snapshot'->'gross') IS DISTINCT FROM 'number' OR (_data->'offer_snapshot'->>'gross')::numeric NOT BETWEEN 0 AND 10000000 OR length(trim(coalesce(_data->'offer_snapshot'->'form'->>'name','')))=0 THEN RAISE EXCEPTION 'Invalid offer snapshot'; END IF;
  IF octet_length((_data->'offer_snapshot')::text)>50000 OR trim(_data->'offer_snapshot'->'form'->>'name') IS DISTINCT FROM trim(_data->>'party') THEN RAISE EXCEPTION 'Offer name must match its recipient'; END IF;
 END IF;
 IF _id IS NOT NULL THEN
   SELECT * INTO r FROM public.letter_gard_letters WHERE id=_id FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Letter not found'; END IF;
   IF r.status NOT IN ('draft','rejected') OR (r.created_by<>auth.uid() AND NOT public.letter_gard_admin()) THEN RAISE EXCEPTION 'Only the creator or Admin can edit an unissued letter'; END IF;
   UPDATE public.letter_gard_letters SET title=trim(_data->>'title'),direction=_data->>'direction',category=coalesce(_data->>'category','General'),letter_type=coalesce(_data->>'letter_type','Letter'),party=trim(_data->>'party'),department=coalesce(_data->>'department',''),issue_date=(_data->>'issue_date')::date,received_date=nullif(_data->>'received_date','')::date,external_reference=coalesce(_data->>'external_reference',''),content=_data->>'content',valid_until=nullif(_data->>'valid_until','')::date,status='draft',note='',offer_snapshot=_data->'offer_snapshot' WHERE id=_id RETURNING id INTO result;
 ELSE
   INSERT INTO public.letter_gard_letters(direction,title,category,letter_type,party,department,issue_date,received_date,external_reference,content,valid_until,created_by,offer_snapshot)
   VALUES(_data->>'direction',trim(_data->>'title'),coalesce(_data->>'category','General'),coalesce(_data->>'letter_type','Letter'),trim(_data->>'party'),coalesce(_data->>'department',''),(_data->>'issue_date')::date,nullif(_data->>'received_date','')::date,coalesce(_data->>'external_reference',''),_data->>'content',nullif(_data->>'valid_until','')::date,auth.uid(),_data->'offer_snapshot') RETURNING id INTO result;
 END IF;
 INSERT INTO public.letter_gard_events(letter_id,actor,action) VALUES(result,auth.uid(),CASE WHEN _id IS NULL THEN 'created' ELSE 'edited' END);
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.letter_gard_act(_id uuid, _action text, _note text DEFAULT '') RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.letter_gard_letters; y integer; n bigint; suffix text;
BEGIN
 IF NOT public.letter_gard_allowed() THEN RAISE EXCEPTION 'Letter Gard access required'; END IF;
 SELECT * INTO r FROM public.letter_gard_letters WHERE id=_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Letter not found'; END IF;
 IF _action='submit' THEN
  IF r.status<>'draft' OR (r.created_by<>auth.uid() AND NOT public.letter_gard_admin()) THEN RAISE EXCEPTION 'Only the creator or Admin can submit a draft'; END IF;
  UPDATE public.letter_gard_letters SET status='pending' WHERE id=_id;
 ELSIF _action='approve' THEN
  IF NOT public.letter_gard_admin() OR r.status<>'pending' THEN RAISE EXCEPTION 'Only Admin can approve a pending letter'; END IF;
  y:=extract(year FROM now() AT TIME ZONE 'Asia/Kolkata');
  INSERT INTO public.letter_gard_counters(year,serial) VALUES(y,1) ON CONFLICT(year) DO UPDATE SET serial=letter_gard_counters.serial+1 RETURNING serial INTO n;
  suffix:=y::text||'/'||lpad(n::text,greatest(6,length(n::text)),'0');
  UPDATE public.letter_gard_letters SET status='approved',approved_by=auth.uid(),approved_at=now(),letter_number='RILOYD/'||CASE WHEN r.direction='incoming' THEN 'IN' ELSE 'OUT' END||'/'||suffix,reference_number='RILOYD/REF/'||suffix,note=_note WHERE id=_id;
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
CREATE OR REPLACE FUNCTION public.letter_gard_grant(_email text, _active boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid;
BEGIN
 IF NOT public.letter_gard_admin() THEN RAISE EXCEPTION 'Only Admin can manage access'; END IF;
 SELECT id INTO uid FROM auth.users WHERE lower(email)=lower(trim(_email));
 IF uid IS NULL THEN RAISE EXCEPTION 'No existing login with this email'; END IF;
 IF _active AND NOT EXISTS(SELECT 1 FROM public.department_staff WHERE user_id=uid AND active) AND NOT EXISTS(SELECT 1 FROM public.crm_memberships WHERE user_id=uid AND active) AND NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=uid AND role::text='admin') THEN RAISE EXCEPTION 'Give this login employee/department access first'; END IF;
 INSERT INTO public.letter_gard_access(user_id,granted_by,active) VALUES(uid,auth.uid(),_active) ON CONFLICT(user_id) DO UPDATE SET active=_active,granted_by=auth.uid();
END $$;
REVOKE ALL ON FUNCTION public.letter_gard_admin(),public.letter_gard_allowed(),public.letter_gard_workspace(),public.letter_gard_save(uuid,jsonb),public.letter_gard_act(uuid,text,text),public.letter_gard_grant(text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.letter_gard_admin(),public.letter_gard_allowed(),public.letter_gard_workspace(),public.letter_gard_save(uuid,jsonb),public.letter_gard_act(uuid,text,text),public.letter_gard_grant(text,boolean) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.letter_gard_offers() RETURNS SETOF public.letter_gard_letters LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.letter_gard_hr() THEN RAISE EXCEPTION 'HR or Admin required'; END IF;
 RETURN QUERY SELECT * FROM public.letter_gard_letters WHERE offer_snapshot IS NOT NULL ORDER BY created_at DESC LIMIT 500;
END $$;
CREATE OR REPLACE FUNCTION public.letter_gard_search_offers(_query text) RETURNS SETOF public.letter_gard_letters LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE q text:=trim(_query);
BEGIN
 IF NOT public.letter_gard_hr() THEN RAISE EXCEPTION 'HR or Admin required'; END IF;
 IF length(q) NOT BETWEEN 2 AND 250 THEN RAISE EXCEPTION 'Use 2 to 250 characters'; END IF;
 RETURN QUERY SELECT l.* FROM public.letter_gard_letters l WHERE l.offer_snapshot IS NOT NULL AND
 (strpos(lower(l.party),lower(q))>0 OR strpos(lower(l.title),lower(q))>0 OR strpos(lower(coalesce(l.letter_number,'')),lower(q))>0 OR strpos(lower(coalesce(l.reference_number,'')),lower(q))>0 OR
 to_tsvector('simple',l.party||' '||l.title||' '||l.content) @@ plainto_tsquery('simple',q))
 ORDER BY (strpos(lower(l.party),lower(q))>0) DESC,l.created_at DESC LIMIT 20;
END $$;
REVOKE ALL ON FUNCTION public.letter_gard_hr(),public.letter_gard_offers(),public.letter_gard_search_offers(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.letter_gard_hr(),public.letter_gard_offers(),public.letter_gard_search_offers(text) TO authenticated,service_role;
CREATE TABLE IF NOT EXISTS public.letter_gard_activity (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind text NOT NULL CHECK(kind IN ('letter_generated','letter_approval','letter_revocation','approval_change','approval_revocation','target_revocation')),
 source_table text NOT NULL, source_id uuid NOT NULL, actor uuid REFERENCES auth.users(id), occurred_at timestamptz NOT NULL DEFAULT now(), details jsonb NOT NULL DEFAULT '{}'
);
GRANT SELECT ON public.letter_gard_activity TO authenticated;
GRANT ALL ON public.letter_gard_activity TO service_role;
ALTER TABLE public.letter_gard_activity ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lg_activity_read ON public.letter_gard_activity;
CREATE POLICY lg_activity_read ON public.letter_gard_activity FOR SELECT TO authenticated USING(public.letter_gard_admin() OR (public.letter_gard_allowed() AND source_table='letter_gard_letters'));
CREATE INDEX IF NOT EXISTS lg_activity_time_idx ON public.letter_gard_activity(occurred_at,kind);
CREATE OR REPLACE FUNCTION public.letter_gard_track_activity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE k text; source uuid; a uuid; d jsonb:='{}';
BEGIN
 IF TG_TABLE_NAME='letter_gard_events' THEN
  source:=NEW.letter_id; a:=NEW.actor;
  k:=CASE NEW.action WHEN 'created' THEN 'letter_generated' WHEN 'approve' THEN 'letter_approval' WHEN 'revoke' THEN 'letter_revocation' END;
 ELSIF TG_TABLE_NAME='critical_changes' THEN
  source:=NEW.id; a:=auth.uid();
  IF NEW.status IS DISTINCT FROM OLD.status THEN
   k:=CASE NEW.status WHEN 'applied' THEN 'approval_change' WHEN 'rejected' THEN 'approval_change' WHEN 'revoked' THEN 'approval_revocation' END;
   d:=jsonb_build_object('status',NEW.status);
  END IF;
 ELSIF TG_TABLE_NAME='crm_target_transfers' THEN
  source:=NEW.id; a:=auth.uid();
  IF OLD.cancelled_at IS NULL AND NEW.cancelled_at IS NOT NULL THEN k:='target_revocation';d:=jsonb_build_object('amount',OLD.amount,'month',NEW.month); END IF;
 END IF;
 IF k IS NOT NULL THEN INSERT INTO public.letter_gard_activity(kind,source_table,source_id,actor,details) VALUES(k,CASE WHEN TG_TABLE_NAME='letter_gard_events' THEN 'letter_gard_letters' ELSE TG_TABLE_NAME END,source,a,d); END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.letter_gard_track_activity() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.letter_gard_track_activity() TO service_role;
DROP TRIGGER IF EXISTS lg_letter_activity ON public.letter_gard_events;
CREATE TRIGGER lg_letter_activity AFTER INSERT ON public.letter_gard_events FOR EACH ROW EXECUTE FUNCTION public.letter_gard_track_activity();
DO $$ BEGIN
 IF to_regclass('public.critical_changes') IS NOT NULL THEN
  EXECUTE 'DROP TRIGGER IF EXISTS lg_approval_activity ON public.critical_changes';
  EXECUTE 'CREATE TRIGGER lg_approval_activity AFTER UPDATE ON public.critical_changes FOR EACH ROW EXECUTE FUNCTION public.letter_gard_track_activity()';
 END IF;
 IF to_regclass('public.crm_target_transfers') IS NOT NULL THEN
  EXECUTE 'DROP TRIGGER IF EXISTS lg_target_activity ON public.crm_target_transfers';
  EXECUTE 'CREATE TRIGGER lg_target_activity AFTER UPDATE ON public.crm_target_transfers FOR EACH ROW EXECUTE FUNCTION public.letter_gard_track_activity()';
 END IF;
END $$;
CREATE OR REPLACE FUNCTION public.letter_gard_analytics(_since date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE summary jsonb; timeline jsonb; recent jsonb;
BEGIN
 IF NOT public.letter_gard_allowed() THEN RAISE EXCEPTION 'Letter Gard access required'; END IF;
 WITH visible AS (SELECT * FROM public.letter_gard_activity WHERE (_since IS NULL OR occurred_at>=_since) AND (public.letter_gard_admin() OR source_table='letter_gard_letters'))
 SELECT jsonb_build_object('letter_generated',count(*) FILTER(WHERE kind='letter_generated'),'letter_approval',count(*) FILTER(WHERE kind='letter_approval'),'letter_revocation',count(*) FILTER(WHERE kind='letter_revocation'),'approval_change',count(*) FILTER(WHERE kind='approval_change'),'approval_revocation',count(*) FILTER(WHERE kind='approval_revocation'),'target_revocation',count(*) FILTER(WHERE kind='target_revocation')) INTO summary FROM visible;
 SELECT coalesce(jsonb_agg(x ORDER BY x.day),'[]') INTO timeline FROM (SELECT (occurred_at AT TIME ZONE 'Asia/Kolkata')::date AS day,kind,count(*) total FROM public.letter_gard_activity WHERE (_since IS NULL OR occurred_at>=_since) AND (public.letter_gard_admin() OR source_table='letter_gard_letters') GROUP BY 1,2) x;
 SELECT coalesce(jsonb_agg(x),'[]') INTO recent FROM (SELECT id,kind,source_id,occurred_at,details FROM public.letter_gard_activity WHERE (_since IS NULL OR occurred_at>=_since) AND (public.letter_gard_admin() OR source_table='letter_gard_letters') ORDER BY occurred_at DESC LIMIT 100) x;
 RETURN jsonb_build_object('counts',summary,'timeline',timeline,'recent',recent,'admin',public.letter_gard_admin());
END $$;
REVOKE ALL ON FUNCTION public.letter_gard_analytics(date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.letter_gard_analytics(date) TO authenticated,service_role;

CREATE TABLE IF NOT EXISTS public.letter_gard_files (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), letter_id uuid NOT NULL REFERENCES public.letter_gard_letters(id), path text NOT NULL UNIQUE,
 file_name text NOT NULL, file_type text NOT NULL, size_bytes bigint NOT NULL CHECK(size_bytes BETWEEN 1 AND 47185920), kind text NOT NULL CHECK(kind IN ('attachment','generated_pdf')),
 artifact_state text NOT NULL, created_by uuid NOT NULL REFERENCES auth.users(id), created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.letter_gard_files TO authenticated;
GRANT ALL ON public.letter_gard_files TO service_role;
ALTER TABLE public.letter_gard_files ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lg_files_read ON public.letter_gard_files;
CREATE POLICY lg_files_read ON public.letter_gard_files FOR SELECT TO authenticated USING(public.letter_gard_allowed());
CREATE OR REPLACE FUNCTION public.letter_gard_attach(_id uuid,_path text,_name text,_type text,_size bigint,_kind text DEFAULT 'attachment') RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE l public.letter_gard_letters;
BEGIN
 IF NOT public.letter_gard_allowed() THEN RAISE EXCEPTION 'Letter Gard access required'; END IF;
 SELECT * INTO l FROM public.letter_gard_letters WHERE id=_id FOR UPDATE;
 IF NOT FOUND OR split_part(_path,'/',1)<>_id::text OR _path LIKE '%..%' OR _path LIKE '%\\%' THEN RAISE EXCEPTION 'Invalid letter file'; END IF;
 IF _kind='attachment' AND l.status NOT IN ('draft','rejected') THEN RAISE EXCEPTION 'Issued letter attachments are locked'; END IF;
 IF _kind NOT IN ('attachment','generated_pdf') OR length(trim(coalesce(_name,'')))=0 THEN RAISE EXCEPTION 'Invalid attachment'; END IF;
 INSERT INTO public.letter_gard_files(letter_id,path,file_name,file_type,size_bytes,kind,artifact_state,created_by) VALUES(_id,_path,left(_name,250),left(_type,100),_size,_kind,l.status,auth.uid());
 INSERT INTO public.letter_gard_events(letter_id,actor,action,note) VALUES(_id,auth.uid(),'file_attached',left(_name,250));
END $$;
CREATE OR REPLACE FUNCTION public.letter_gard_files_for(_id uuid) RETURNS SETOF public.letter_gard_files LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.letter_gard_allowed() THEN RAISE EXCEPTION 'Letter Gard access required'; END IF;
 RETURN QUERY SELECT * FROM public.letter_gard_files WHERE letter_id=_id ORDER BY created_at DESC;
END $$;
REVOKE ALL ON FUNCTION public.letter_gard_attach(uuid,text,text,text,bigint,text),public.letter_gard_files_for(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.letter_gard_attach(uuid,text,text,text,bigint,text),public.letter_gard_files_for(uuid) TO authenticated,service_role;
-- Create the PRIVATE letter-gard-files bucket with the storage tool after the existing backend is reconnected.
-- These policies do not create a bucket or change any existing storage rules.
DO $$ BEGIN
 IF to_regclass('storage.objects') IS NOT NULL THEN
  EXECUTE 'DROP POLICY IF EXISTS lg_storage_read ON storage.objects';
  EXECUTE 'CREATE POLICY lg_storage_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id=''letter-gard-files'' AND public.letter_gard_allowed())';
  EXECUTE 'DROP POLICY IF EXISTS lg_storage_upload ON storage.objects';
  EXECUTE 'CREATE POLICY lg_storage_upload ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id=''letter-gard-files'' AND public.letter_gard_allowed() AND EXISTS(SELECT 1 FROM public.letter_gard_letters l WHERE l.id::text=split_part(name,''/'',1)))';
 END IF;
END $$;
-- Existing historic audit records are retained; tracking above starts when this update is applied.
COMMIT;

