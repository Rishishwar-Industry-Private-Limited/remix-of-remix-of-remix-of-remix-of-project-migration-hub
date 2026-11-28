ALTER TABLE public.exam_sessions ADD COLUMN IF NOT EXISTS face_warning_at timestamptz, ADD COLUMN IF NOT EXISTS sound_warning_at timestamptz, ADD COLUMN IF NOT EXISTS face_signal_at timestamptz, ADD COLUMN IF NOT EXISTS sound_signal_at timestamptz;
CREATE OR REPLACE FUNCTION public.exam_record_signal(_session uuid,_event uuid,_kind text,_note text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.exam_sessions; a text := 'warn'; t timestamptz := clock_timestamp(); lw timestamptz; ls timestamptz; c integer; gap integer; penalty integer := 0; next_at timestamptz;
BEGIN
SELECT * INTO s FROM public.exam_sessions WHERE id=_session FOR UPDATE;
IF s.id IS NULL THEN RAISE EXCEPTION 'Unknown exam session'; END IF;
IF _kind NOT IN ('faces','sound','key','device','hidden','fullscreen','blur') THEN RAISE EXCEPTION 'Invalid signal'; END IF;
IF EXISTS(SELECT 1 FROM public.exam_evidence WHERE id=_event) THEN RETURN jsonb_build_object('deadline',s.deadline,'faceWarnings',s.face_warnings,'soundWarnings',s.sound_warnings,'keyWarnings',s.key_warnings,'action',CASE WHEN s.submission_reason<>'' THEN 'submit' ELSE 'ignore' END,'penaltySeconds',0,'nextWarningAt',null); END IF;
INSERT INTO public.exam_evidence(id,session_id,kind,note) VALUES(_event,_session,_kind,left(_note,240));
IF s.submission_reason<>'' OR s.deadline<=t THEN a:='submit';
ELSIF _kind IN ('faces','sound') THEN
IF _kind='faces' THEN c:=s.face_warnings; lw:=s.face_warning_at; ls:=s.face_signal_at; ELSE c:=s.sound_warnings; lw:=s.sound_warning_at; ls:=s.sound_signal_at; END IF;
gap:=CASE WHEN c<=1 THEN 300 WHEN c=2 THEN 180 ELSE 120 END;
next_at:=COALESCE(lw + make_interval(secs=>gap),t);
IF c>=3 THEN next_at:=greatest(next_at,s.started_at+interval '8 minutes'); END IF;
IF ls IS NOT NULL AND t<ls+interval '15 seconds' THEN a:='ignore';
ELSIF c>0 AND t<next_at THEN a:='reminder'; ls:=t;
ELSE c:=least(c+1,4); lw:=t; ls:=t;
IF c>1 THEN penalty:=180; s.deadline:=greatest(s.deadline-interval '3 minutes',s.started_at+interval '8 minutes'); END IF;
a:=CASE WHEN c>=4 THEN 'submit' WHEN c>1 THEN 'warn-penalty' ELSE 'warn' END;
next_at:=lw+make_interval(secs=>CASE WHEN c=1 THEN 300 WHEN c=2 THEN 180 ELSE 120 END);
END IF;
IF _kind='faces' THEN s.face_warnings:=c; s.face_warning_at:=lw; s.face_signal_at:=ls; ELSE s.sound_warnings:=c; s.sound_warning_at:=lw; s.sound_signal_at:=ls; END IF;
ELSIF _kind='key' THEN s.key_warnings:=least(s.key_warnings+1,4); IF s.key_warnings>=4 THEN a:='submit'; END IF;
ELSE a:='submit'; END IF;
IF a='submit' AND s.submission_reason='' THEN s.submission_reason:=left(CASE WHEN s.deadline<=t THEN 'Exam time completed' ELSE _note END,240); END IF;
UPDATE public.exam_sessions SET deadline=s.deadline, face_warnings=s.face_warnings, sound_warnings=s.sound_warnings,key_warnings=s.key_warnings,submission_reason=s.submission_reason,face_warning_at=s.face_warning_at,sound_warning_at=s.sound_warning_at,face_signal_at=s.face_signal_at,sound_signal_at=s.sound_signal_at WHERE id=_session;
RETURN jsonb_build_object('deadline',s.deadline,'faceWarnings',s.face_warnings,'soundWarnings',s.sound_warnings,'keyWarnings',s.key_warnings,'action',a,'penaltySeconds',penalty,'nextWarningAt',next_at);
END $$;
REVOKE ALL ON FUNCTION public.exam_record_signal(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.exam_record_signal(uuid,uuid,text,text) TO service_role;