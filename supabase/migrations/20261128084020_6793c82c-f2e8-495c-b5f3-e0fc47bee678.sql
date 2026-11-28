DO $test_seed$
BEGIN
  IF EXISTS (SELECT 1 FROM public.education_support_registrations WHERE id='dc3b7e94-b6f3-4b6e-9d41-05d8ba1a1902'::uuid OR ack_number='TEST-EDU-261128-01') THEN
    RAISE EXCEPTION 'Test applicant identifier already exists; refusing to overwrite';
  END IF;
  -- Suppress submission side effects for this single explicit dummy insert only.
  -- No live tables, trigger definitions or numbering counters are changed.
  LOCK TABLE public.education_support_registrations IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.education_support_registrations'::regclass AND NOT tgisinternal AND tgenabled <> 'O') THEN
    RAISE EXCEPTION 'Unexpected trigger state; refusing to change it';
  END IF;
  ALTER TABLE public.education_support_registrations DISABLE TRIGGER USER;
  INSERT INTO public.education_support_registrations
  (id,ack_number,registration_id,student_category,current_class,institution_name,student_name,father_name,mother_name,date_of_birth,gender,nationality,mobile,email,permanent_address,current_address,state,district,city,pin_code,is_minor,guardian_name,guardian_mobile,guardian_relationship,without_coordinator,application_type,registration_fee,payment_status,receipt_token_hash,status,form_status,declarations,status_reason)
  VALUES
  ('dc3b7e94-b6f3-4b6e-9d41-05d8ba1a1902','TEST-EDU-261128-01','TEST-EDU-261128-01','school','4','ZZTEST Device Trial School','ZZTEST Education Device Trial','ZZTEST Guardian','ZZTEST Parent','2016-01-01','Male','Indian','9000000128','zztest.education.261128.0837@example.invalid','ZZTEST not a real address','ZZTEST not a real address','Uttar Pradesh','Lucknow','Lucknow','226001',true,'ZZTEST Guardian','9000000128','Father',true,'scholarship_25k',0,'paid',encode(extensions.digest(gen_random_uuid()::text,'sha256'),'hex'),'submitted','submitted','{"test_only":true,"purpose":"User-requested camera/microphone and applicant exam trial; no real payment"}'::jsonb,'TEST ONLY: simulated verified eligibility, zero fee, no real payment, no receipt. Keep until user completes device trial.');
  ALTER TABLE public.education_support_registrations ENABLE TRIGGER USER;
END;
$test_seed$;