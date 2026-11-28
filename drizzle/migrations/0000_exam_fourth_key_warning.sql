CREATE OR REPLACE FUNCTION public.exam_record_signal(_session uuid,_event uuid,_kind text,_note text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.exam_sessions; a text := 'warn';
BEGIN
SELECT * INTO s FROM public.exam_sessions WHERE id=_session FOR UPDATE;
IF s.id IS NULL THEN RAISE EXCEPTION 'Unknown exam session'; END IF;
IF _kind NOT IN ('faces','sound','key','device','hidden','fullscreen','blur') THEN RAISE EXCEPTION 'Invalid signal'; END IF;
IF EXISTS(SELECT 1 FROM public.exam_evidence WHERE id=_event) THEN RETURN jsonb_build_object('deadline',s.deadline,'faceWarnings',s.face_warnings,'soundWarnings',s.sound_warnings,'keyWarnings',s.key_warnings,'action',CASE WHEN s.submission_reason<>'' THEN 'submit' ELSE 'warn' END); END IF;
INSERT INTO public.exam_evidence(id,session_id,kind,note) VALUES(_event,_session,_kind,left(_note,240));
IF s.submission_reason='' THEN
IF _kind='faces' THEN s.face_warnings:=s.face_warnings+1; IF s.face_warnings=1 THEN s.deadline:=s.deadline-interval '5 minutes'; a:='warn-penalty'; ELSE a:='submit'; END IF;
ELSIF _kind='sound' THEN s.sound_warnings:=s.sound_warnings+1; IF s.sound_warnings=1 THEN s.deadline:=s.deadline-interval '5 minutes'; a:='warn-penalty'; ELSE a:='submit'; END IF;
ELSIF _kind='key' THEN s.key_warnings:=s.key_warnings+1; IF s.key_warnings>=4 THEN a:='submit'; END IF;
ELSE a:='submit'; END IF;
IF a='submit' THEN s.submission_reason:=left(_note,240); END IF;
UPDATE public.exam_sessions SET deadline=s.deadline,face_warnings=s.face_warnings,sound_warnings=s.sound_warnings,key_warnings=s.key_warnings,submission_reason=s.submission_reason WHERE id=_session;
ELSE a:='submit'; END IF;
RETURN jsonb_build_object('deadline',s.deadline,'faceWarnings',s.face_warnings,'soundWarnings',s.sound_warnings,'keyWarnings',s.key_warnings,'action',a);
END $$;
REVOKE ALL ON FUNCTION public.exam_record_signal(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.exam_record_signal(uuid,uuid,text,text) TO service_role;