CREATE TABLE public.exam_scholarship_letters (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), candidate_id uuid NOT NULL REFERENCES public.education_support_registrations(id), result_id uuid NOT NULL UNIQUE REFERENCES public.practice_exam_results(id), applicant_details jsonb NOT NULL, title text NOT NULL DEFAULT 'Congratulations on your final examination result', content text NOT NULL, scholarship_terms text NOT NULL DEFAULT '', letter_id uuid UNIQUE REFERENCES public.letter_gard_letters(id), created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.exam_scholarship_letters TO authenticated;
GRANT ALL ON public.exam_scholarship_letters TO service_role;
ALTER TABLE public.exam_scholarship_letters ENABLE ROW LEVEL SECURITY;
CREATE POLICY exam_scholarship_admin_read ON public.exam_scholarship_letters FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()),'admin')));
CREATE INDEX exam_scholarship_candidate_idx ON public.exam_scholarship_letters(candidate_id,created_at DESC);
CREATE OR REPLACE FUNCTION public.exam_queue_scholarship_letter() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.education_support_registrations; details jsonb;
BEGIN
IF NEW.exam_mode<>'final' OR NEW.total_questions<=0 OR NEW.score/(NEW.total_questions*2.0)<0.8 THEN RETURN NEW; END IF;
SELECT * INTO r FROM public.education_support_registrations WHERE id=NEW.candidate_id;
IF r.payment_status<>'paid' THEN RETURN NEW; END IF;
details:=jsonb_build_object('name',r.student_name,'reference',r.ack_number,'category',r.student_category,'class',r.current_class,'course',r.course_name,'sector',r.education_sector,'appliedFor',r.application_type,'institution',r.institution_name,'mobile',r.mobile,'email',r.email,'address',r.current_address,'percentage',round(NEW.score/(NEW.total_questions*2.0)*100,2));
INSERT INTO public.exam_scholarship_letters(candidate_id,result_id,applicant_details,content) VALUES(r.id,NEW.id,details,'Congratulations, '||r.student_name||'! You scored '||(details->>'percentage')||'% in your final examination. Application reference: '||r.ack_number||'. Applied for: '||r.application_type||'. Education category: '||r.student_category||' / '||coalesce(r.current_class,r.course_name,'')||'. Scholarship terms will be confirmed by Admin before this letter is issued.') ON CONFLICT(result_id) DO NOTHING;
INSERT INTO public.notifications(user_id,kind,title,body,link) SELECT user_id,'action','Scholarship letter awaiting review',r.student_name||' · '||r.ack_number,'/admin' FROM public.user_roles WHERE role::text='admin';
RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.exam_queue_scholarship_letter() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER exam_final_scholarship_letter AFTER INSERT ON public.practice_exam_results FOR EACH ROW EXECUTE FUNCTION public.exam_queue_scholarship_letter();
INSERT INTO public.exam_scholarship_letters(candidate_id,result_id,applicant_details,content) SELECT r.id,p.id,jsonb_build_object('name',r.student_name,'reference',r.ack_number,'category',r.student_category,'class',r.current_class,'course',r.course_name,'sector',r.education_sector,'appliedFor',r.application_type,'institution',r.institution_name,'mobile',r.mobile,'email',r.email,'address',r.current_address,'percentage',round(p.score/(p.total_questions*2.0)*100,2)),'Congratulations, '||r.student_name||'! Your final examination score is '||round(p.score/(p.total_questions*2.0)*100,2)||'%. Scholarship terms await Admin approval.' FROM public.practice_exam_results p JOIN public.education_support_registrations r ON r.id=p.candidate_id WHERE p.exam_mode='final' AND p.total_questions>0 AND p.score/(p.total_questions*2.0)>=0.8 AND r.payment_status='paid' ON CONFLICT(result_id) DO NOTHING;
CREATE OR REPLACE FUNCTION public.exam_save_scholarship_letter(_id uuid,_title text,_content text,_terms text,_approve boolean DEFAULT false) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d public.exam_scholarship_letters; lid uuid; l public.letter_gard_letters;
BEGIN
IF NOT public.letter_gard_admin() THEN RAISE EXCEPTION 'Admin approval required'; END IF;
IF length(trim(_title)) NOT BETWEEN 1 AND 250 OR length(trim(_content)) NOT BETWEEN 3 AND 90000 OR length(_terms)>5000 THEN RAISE EXCEPTION 'Invalid letter'; END IF;
IF _approve AND length(trim(_terms))=0 THEN RAISE EXCEPTION 'Enter scholarship terms before approval'; END IF;
SELECT * INTO d FROM public.exam_scholarship_letters WHERE id=_id FOR UPDATE;
IF NOT FOUND THEN RAISE EXCEPTION 'Letter not found'; END IF;
lid:=d.letter_id;
IF lid IS NOT NULL THEN SELECT * INTO l FROM public.letter_gard_letters WHERE id=lid FOR UPDATE; IF l.status IN ('approved','revoked') THEN RAISE EXCEPTION 'Issued letters cannot be edited here'; END IF; END IF;
IF lid IS NULL THEN
INSERT INTO public.letter_gard_letters(direction,title,category,letter_type,party,department,issue_date,content,status,created_by,recipient_address,salutation,closing_text,letter_details) VALUES('outgoing',_title,'Education Support','Congratulations Letter',d.applicant_details->>'name','Scholarship',(now() AT TIME ZONE 'Asia/Kolkata')::date,_content||E'\n\nScholarship: '||_terms,'pending',auth.uid(),coalesce(d.applicant_details->>'address',''),'Dear '||(d.applicant_details->>'name')||',','Yours sincerely',jsonb_build_object('examScholarshipId',d.id,'templateFields',d.applicant_details||jsonb_build_object('Scholarship terms',_terms))) RETURNING id INTO lid;
ELSE UPDATE public.letter_gard_letters SET title=_title,content=_content||E'\n\nScholarship: '||_terms,status='pending',letter_details=jsonb_build_object('examScholarshipId',d.id,'templateFields',d.applicant_details||jsonb_build_object('Scholarship terms',_terms)) WHERE id=lid; END IF;
UPDATE public.exam_scholarship_letters SET title=_title,content=_content,scholarship_terms=_terms,letter_id=lid WHERE id=d.id;
INSERT INTO public.letter_gard_events(letter_id,actor,action,note) VALUES(lid,auth.uid(),'scholarship_edit','Scholarship draft reviewed');
IF _approve THEN PERFORM public.letter_gard_approve(lid,NULL,NULL); END IF;
RETURN lid;
END $$;
REVOKE ALL ON FUNCTION public.exam_save_scholarship_letter(uuid,text,text,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.exam_save_scholarship_letter(uuid,text,text,text,boolean) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.exam_scholarship_issue_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF NEW.status='approved' AND OLD.status<>'approved' AND EXISTS(SELECT 1 FROM public.exam_scholarship_letters WHERE letter_id=NEW.id AND length(trim(scholarship_terms))=0) THEN RAISE EXCEPTION 'Admin must enter scholarship terms before issuing this letter'; END IF; RETURN NEW; END $$;
CREATE TRIGGER exam_scholarship_issue_guard BEFORE UPDATE ON public.letter_gard_letters FOR EACH ROW EXECUTE FUNCTION public.exam_scholarship_issue_guard();