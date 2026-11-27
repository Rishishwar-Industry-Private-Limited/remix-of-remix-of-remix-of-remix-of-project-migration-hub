CREATE TABLE public.letter_gard_logistics (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 letter_id uuid NOT NULL REFERENCES public.letter_gard_letters(id),
 direction text NOT NULL,
 data jsonb NOT NULL,
 actor uuid NOT NULL,
 actor_name text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 receipt_token text UNIQUE,
 receipt_number text UNIQUE
);
GRANT SELECT ON public.letter_gard_logistics TO authenticated;
GRANT ALL ON public.letter_gard_logistics TO service_role;
ALTER TABLE public.letter_gard_logistics ENABLE ROW LEVEL SECURITY;
CREATE POLICY logistics_read ON public.letter_gard_logistics FOR SELECT TO authenticated USING (public.letter_gard_can_read(letter_id));
CREATE INDEX letter_gard_logistics_letter_created_idx ON public.letter_gard_logistics(letter_id,created_at DESC);
CREATE INDEX letter_gard_logistics_actor_idx ON public.letter_gard_logistics(actor);
CREATE OR REPLACE FUNCTION public.letter_gard_record_delivery(_id uuid, _data jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE l public.letter_gard_letters; rid uuid := gen_random_uuid(); k text; m text := _data->>'mode'; at_time timestamptz;
BEGIN
 IF auth.uid() IS NULL OR NOT public.letter_gard_allowed() OR NOT public.letter_gard_can_read(_id) THEN RAISE EXCEPTION 'Letter access required'; END IF;
 SELECT * INTO l FROM public.letter_gard_letters WHERE id=_id AND deleted_at IS NULL FOR UPDATE;
 IF NOT FOUND OR l.status='revoked' THEN RAISE EXCEPTION 'Letter unavailable'; END IF;
 IF l.direction='outgoing' AND (l.status<>'approved' OR l.release_date > (now() AT TIME ZONE 'Asia/Kolkata')::date) THEN RAISE EXCEPTION 'Only approved, released letters can be dispatched'; END IF;
 IF jsonb_typeof(_data)<>'object' OR octet_length(_data::text)>24000 THEN RAISE EXCEPTION 'Invalid delivery details'; END IF;
 FOREACH k IN ARRAY ARRAY['person','handler','location','documents','occurred_at','status'] LOOP
 IF length(trim(coalesce(_data->>k,'')))=0 THEN RAISE EXCEPTION 'Required delivery field: %',k; END IF;
 END LOOP;
 IF m IS NULL OR m NOT IN ('hand','post','courier','email','whatsapp','other') THEN RAISE EXCEPTION 'Invalid delivery mode'; END IF;
 IF (_data->>'status') NOT IN ('received','sent','delivered','returned') OR (l.direction='incoming' AND _data->>'status'<>'received') OR (l.direction='outgoing' AND _data->>'status'='received') THEN RAISE EXCEPTION 'Invalid delivery status'; END IF;
 IF m IN ('post','courier') AND (coalesce(_data->>'carrier','')='' OR coalesce(_data->>'tracking','')='') THEN RAISE EXCEPTION 'Postal service and tracking number required'; END IF;
 IF m='email' AND (coalesce(_data->>'email','')='' OR coalesce(_data->>'sender_email','')='' OR coalesce(_data->>'message_id','')='') THEN RAISE EXCEPTION 'Email addresses and message reference required'; END IF;
 IF m='whatsapp' AND coalesce(_data->>'phone','')='' THEN RAISE EXCEPTION 'WhatsApp number required'; END IF;
 at_time := (_data->>'occurred_at')::timestamptz;
 IF at_time>now()+interval '5 minutes' THEN RAISE EXCEPTION 'Receiving/delivery cannot be in the future'; END IF;
 IF l.direction='outgoing' AND (at_time AT TIME ZONE 'Asia/Kolkata')::date < l.issue_date THEN RAISE EXCEPTION 'Delivery cannot precede issue date'; END IF;
 INSERT INTO public.letter_gard_logistics(id,letter_id,direction,data,actor,actor_name,receipt_token,receipt_number)
 VALUES(rid,_id,l.direction,_data,auth.uid(),coalesce(nullif(public.c_staff_name(auth.uid()),''),'Letter Gard staff'),CASE WHEN l.direction='incoming' THEN encode(gen_random_bytes(32),'hex') END,CASE WHEN l.direction='incoming' THEN 'RCV/SLIP/'||to_char(at_time AT TIME ZONE 'Asia/Kolkata','YYYYMMDD')||'/'||upper(replace(rid::text,'-','')) END);
 IF l.direction='outgoing' THEN UPDATE public.letter_gard_letters SET dispatched_at=at_time,dispatch_mode=m WHERE id=_id; END IF;
 INSERT INTO public.letter_gard_events(letter_id,actor,action,note) VALUES(_id,auth.uid(),CASE WHEN l.direction='incoming' THEN 'receiving_recorded' ELSE 'delivery_recorded' END,left(m||' · '||(_data->>'status')||' · '||(_data->>'person'),2000));
 RETURN rid;
END; $$;
REVOKE ALL ON FUNCTION public.letter_gard_record_delivery(uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.letter_gard_record_delivery(uuid,jsonb) TO authenticated,service_role;