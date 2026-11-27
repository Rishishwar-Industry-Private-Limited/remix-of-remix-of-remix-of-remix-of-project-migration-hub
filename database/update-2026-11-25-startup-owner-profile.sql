CREATE OR REPLACE FUNCTION public.startup_save_company(_input jsonb, _id uuid DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid:=auth.uid(); result_id uuid; request_row public.account_signup_requests;
BEGIN
 IF uid IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
 SELECT * INTO request_row FROM public.account_signup_requests WHERE user_id=uid;
 IF FOUND THEN
  IF request_row.user_type <> 'startup' OR request_row.admin_status <> 'approved' THEN RAISE EXCEPTION 'Administrator must approve a startup account before company registration'; END IF;
 END IF;
 IF jsonb_typeof(_input) <> 'object' OR length(btrim(coalesce(_input->>'name',''))) NOT BETWEEN 2 AND 160 OR length(coalesce(_input->>'phone','')) NOT BETWEEN 8 AND 20 OR length(_input::text)>20000 THEN RAISE EXCEPTION 'Check company name and phone'; END IF;
 IF coalesce(_input->>'kind','startup') NOT IN ('startup','business','manpower') THEN RAISE EXCEPTION 'Invalid company type'; END IF;
 IF _id IS NULL THEN
  IF EXISTS(SELECT 1 FROM public.venture_clients WHERE owner_user_id=uid) THEN RAISE EXCEPTION 'Your company is already registered'; END IF;
  INSERT INTO public.venture_clients(owner_user_id,kind,category,name,sector,founder_name,email,phone,city,website,pitch)
  VALUES(uid,coalesce(_input->>'kind','startup'),coalesce(_input->>'category','idea'),btrim(_input->>'name'),left(coalesce(_input->>'sector',''),160),left(coalesce(_input->>'founder_name',''),120),left(coalesce(_input->>'email',''),254),_input->>'phone',left(coalesce(_input->>'city',''),120),left(coalesce(_input->>'website',''),500),left(coalesce(_input->>'pitch',''),10000)) RETURNING id INTO result_id;
 ELSE
  UPDATE public.venture_clients SET name=btrim(_input->>'name'),sector=left(coalesce(_input->>'sector',''),160),founder_name=left(coalesce(_input->>'founder_name',''),120),email=left(coalesce(_input->>'email',''),254),phone=_input->>'phone',city=left(coalesce(_input->>'city',''),120),website=left(coalesce(_input->>'website',''),500),cin=left(coalesce(_input->>'cin',''),100),gst=left(coalesce(_input->>'gst',''),100),category=coalesce(_input->>'category','idea'),pitch=left(coalesce(_input->>'pitch',''),10000),updated_at=now() WHERE id=_id AND owner_user_id=uid RETURNING id INTO result_id;
  IF result_id IS NULL THEN RAISE EXCEPTION 'Company not found or not yours'; END IF;
 END IF;
 RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.startup_save_company(jsonb,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.startup_save_company(jsonb,uuid) TO authenticated;