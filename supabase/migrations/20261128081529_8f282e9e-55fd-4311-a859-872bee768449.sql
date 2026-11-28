CREATE TEMP TABLE cleanup_targets (table_name text NOT NULL, row_id text NOT NULL, PRIMARY KEY(table_name,row_id)) ON COMMIT DROP;
INSERT INTO cleanup_targets
SELECT 'contact_submissions',id::text FROM public.contact_submissions WHERE id IN ('514d779f-1d81-4da3-9af1-8cf5f4113ddd','3ffe3d52-0119-4b3c-997a-91a363239913','27c2dce8-080e-40e2-950e-0e950e98a76c','20d31c39-c8a6-48e2-8d71-af67325ec94f') AND email LIKE 'zztest.%@example.com'
UNION ALL SELECT 'registration_applications',id::text FROM public.registration_applications WHERE id IN ('46395293-aa7b-48f7-a25d-a8b49f1dde95','1f464e8a-fdb8-4ef1-95e6-359a3c27e526','4a2e9eaa-b2ba-401e-91d2-3011bb7843ad','cd89e67f-9699-449c-aaa8-2792bbfeead7','8e94e891-46a0-4fd0-b131-5f9f6444b7fb','f7199c3c-33fd-4aa5-915b-2eacdfa3c4af') AND email LIKE 'zztest.%@example.com'
UNION ALL SELECT 'education_support_registrations',id::text FROM public.education_support_registrations WHERE id IN ('e60a2604-0a68-40fe-b828-d2e33463b135','2be1b440-7132-4ebb-ac82-89d36a8db0bb','468c4dd0-898f-47b0-a567-b5422f170e28','6b6afbd4-3678-4fd0-8409-6fd97f6db0ed','a1e9f927-4725-4185-a76d-faaed99c32a6') AND email LIKE 'zztest.%@example.com'
UNION ALL SELECT 'foundation_submissions',id::text FROM public.foundation_submissions WHERE id='8c796a8a-d450-4295-872d-fb4f98651f78' AND email LIKE 'zztest.%@example.com'
UNION ALL SELECT 'young_innovators_registrations',id::text FROM public.young_innovators_registrations WHERE id='f4c0f23b-f496-4e3f-a60e-68c498a4a938' AND to_jsonb(young_innovators_registrations)::text ILIKE '%zztest%';
DO $$ BEGIN IF (SELECT count(*) FROM cleanup_targets)<>17 THEN RAISE EXCEPTION 'Unexpected test submission inventory'; END IF; END $$;
INSERT INTO cleanup_targets SELECT 'crm_customers',id::text FROM public.crm_customers WHERE email LIKE 'zztest.%@example.com' AND full_name LIKE 'ZZTEST %' AND created_at>='2026-11-28 07:13+00' AND created_at<'2026-11-28 07:30+00';
INSERT INTO cleanup_targets SELECT 'crm_leads',id::text FROM public.crm_leads WHERE customer_id::text IN (SELECT row_id FROM cleanup_targets WHERE table_name='crm_customers') AND source_id::text IN (SELECT row_id FROM cleanup_targets) AND created_at>='2026-11-28 07:13+00' AND created_at<'2026-11-28 07:30+00';
INSERT INTO cleanup_targets SELECT 'customer_tickets',id::text FROM public.customer_tickets WHERE email LIKE 'zztest.%@example.com' AND full_name LIKE 'ZZTEST %' AND created_at>='2026-11-28 07:13+00' AND created_at<'2026-11-28 07:30+00';
INSERT INTO cleanup_targets SELECT 'programme_payments',id::text FROM public.programme_payments WHERE payer_email LIKE 'zztest.%@example.com' AND application_id::text IN (SELECT row_id FROM cleanup_targets WHERE table_name='registration_applications');
INSERT INTO cleanup_targets SELECT 'customer_form_entries',id::text FROM public.customer_form_entries WHERE name_normalized LIKE 'zztest %' AND created_at>='2026-11-28 07:13+00' AND created_at<'2026-11-28 07:30+00';
INSERT INTO cleanup_targets SELECT 'email_outbox',id::text FROM public.email_outbox WHERE email LIKE 'zztest.%@example.com' AND lead_id::text IN (SELECT row_id FROM cleanup_targets WHERE table_name='crm_leads');
INSERT INTO cleanup_targets SELECT 'whatsapp_outbox',id::text FROM public.whatsapp_outbox WHERE full_name LIKE 'ZZTEST %' AND lead_id::text IN (SELECT row_id FROM cleanup_targets WHERE table_name='crm_leads');
INSERT INTO cleanup_targets SELECT 'notifications',id::text FROM public.notifications WHERE id IN ('20fec627-9850-4425-b37c-49c081a86114','e729da41-5d20-4bcd-9e74-de43b641cf3c','355ddfd8-8ac1-4d32-8a40-b083eb692707','263d953a-a126-4202-bd11-63e5b2144898','3d9e9bde-8fdd-445d-b1a4-1a1d0fd8d33f','889cf79e-cca7-47cf-844d-7d7734cc57eb','7243e1f4-6b43-4f94-bf35-9243958a8a19','c50297e8-ceb6-45d2-924d-0f3b6edcb804','6c7401b2-612a-4e2e-b946-76f95b0667a3','85fa4607-566d-4860-b12b-917bc208b8fa','f32e2584-893f-4eb7-98be-5f77c75287d3','4ad833ba-ba33-4dbc-8c0f-35f22d9c1619','452fa64f-f06c-462e-a811-0a736504e0db','d1a0a7f6-4126-4b18-91d5-eeef99cd23cc','7581aaad-30c5-4b52-a12d-0c3c06ea778d','0db2e26b-32a1-465a-9630-8d0e1acc55a0','7e9134b3-999d-4219-aea2-d84f5795c1b5','50b782e7-f3a5-4090-8193-46da381fd1cc','0b4d85ee-3a98-4388-bfe3-41779c0ebe10') AND created_at>='2026-11-28 07:13+00' AND created_at<'2026-11-28 07:30+00';
INSERT INTO cleanup_targets SELECT 'sheet_mirror_queue',id::text FROM public.sheet_mirror_queue WHERE row_id::text IN(SELECT row_id FROM cleanup_targets);
INSERT INTO cleanup_targets SELECT 'customer_ticket_events',id::text FROM public.customer_ticket_events WHERE ticket_id::text IN(SELECT row_id FROM cleanup_targets WHERE table_name='customer_tickets');
INSERT INTO cleanup_targets SELECT 'crm_lead_assignments',id::text FROM public.crm_lead_assignments WHERE lead_id::text IN(SELECT row_id FROM cleanup_targets WHERE table_name='crm_leads');
DO $$ BEGIN
IF (SELECT count(*) FROM cleanup_targets WHERE table_name='crm_leads')<>15 OR (SELECT count(*) FROM cleanup_targets WHERE table_name='crm_customers')<>10 OR (SELECT count(*) FROM cleanup_targets WHERE table_name='customer_tickets')<>10 OR (SELECT count(*) FROM cleanup_targets WHERE table_name='customer_form_entries')<>17 OR (SELECT count(*) FROM cleanup_targets WHERE table_name='email_outbox')<>15 OR (SELECT count(*) FROM cleanup_targets WHERE table_name='whatsapp_outbox')<>15 OR (SELECT count(*) FROM cleanup_targets WHERE table_name='notifications')<>19 THEN RAISE EXCEPTION 'Unexpected dependent test inventory'; END IF;
IF EXISTS(SELECT 1 FROM public.crm_leads WHERE customer_id::text IN(SELECT row_id FROM cleanup_targets WHERE table_name='crm_customers') AND id::text NOT IN(SELECT row_id FROM cleanup_targets WHERE table_name='crm_leads')) THEN RAISE EXCEPTION 'Customer has non-test lead'; END IF;
IF EXISTS(SELECT 1 FROM public.crm_collections WHERE lead_id::text IN(SELECT row_id FROM cleanup_targets WHERE table_name='crm_leads')) OR EXISTS(SELECT 1 FROM public.exam_sessions WHERE candidate_id::text IN(SELECT row_id FROM cleanup_targets WHERE table_name='education_support_registrations')) OR EXISTS(SELECT 1 FROM public.practice_exam_results WHERE candidate_id::text IN(SELECT row_id FROM cleanup_targets WHERE table_name='education_support_registrations')) THEN RAISE EXCEPTION 'Test records have protected financial or exam dependencies'; END IF;
END $$;
CREATE TEMP TABLE cleanup_fingerprints(table_name text PRIMARY KEY, fingerprint text) ON COMMIT DROP;
DO $$ DECLARE t record; f text; BEGIN
FOR t IN SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' LOOP
EXECUTE format('SELECT md5(coalesce(string_agg(md5(to_jsonb(r)::text), %L ORDER BY md5(to_jsonb(r)::text)),%L)) FROM public.%I r WHERE NOT EXISTS(SELECT 1 FROM cleanup_targets c WHERE c.table_name=%L AND c.row_id=to_jsonb(r)->>%L)', '', '', t.table_name,t.table_name,'id') INTO f;
INSERT INTO cleanup_fingerprints VALUES(t.table_name,f);
END LOOP;
INSERT INTO cleanup_fingerprints SELECT 'auth.users',md5(coalesce(string_agg(md5(to_jsonb(r)::text),'' ORDER BY md5(to_jsonb(r)::text)),'')) FROM auth.users r;
END $$;
DELETE FROM public.email_outbox WHERE id::text IN(SELECT row_id FROM cleanup_targets WHERE table_name='email_outbox');
DELETE FROM public.whatsapp_outbox WHERE id::text IN(SELECT row_id FROM cleanup_targets WHERE table_name='whatsapp_outbox');
DELETE FROM public.sheet_mirror_queue WHERE id::text IN(SELECT row_id FROM cleanup_targets WHERE table_name='sheet_mirror_queue');
DELETE FROM public.notifications WHERE id::text IN(SELECT row_id FROM cleanup_targets WHERE table_name='notifications');
DELETE FROM public.customer_ticket_events WHERE id::text IN(SELECT row_id FROM cleanup_targets WHERE table_name='customer_ticket_events');
DELETE FROM public.customer_tickets WHERE id::text IN(SELECT row_id FROM cleanup_targets WHERE table_name='customer_tickets');
DELETE FROM public.crm_lead_assignments WHERE id::text IN(SELECT row_id FROM cleanup_targets WHERE table_name='crm_lead_assignments');
DELETE FROM public.crm_leads WHERE id::text IN(SELECT row_id FROM cleanup_targets WHERE table_name='crm_leads');
DELETE FROM public.crm_customers WHERE id::text IN(SELECT row_id FROM cleanup_targets WHERE table_name='crm_customers');
DELETE FROM public.programme_payments WHERE id::text IN(SELECT row_id FROM cleanup_targets WHERE table_name='programme_payments');
DELETE FROM public.customer_form_entries WHERE id::text IN(SELECT row_id FROM cleanup_targets WHERE table_name='customer_form_entries');
DELETE FROM public.contact_submissions WHERE id::text IN(SELECT row_id FROM cleanup_targets WHERE table_name='contact_submissions');
DELETE FROM public.foundation_submissions WHERE id::text IN(SELECT row_id FROM cleanup_targets WHERE table_name='foundation_submissions');
DELETE FROM public.registration_applications WHERE id::text IN(SELECT row_id FROM cleanup_targets WHERE table_name='registration_applications');
DELETE FROM public.young_innovators_registrations WHERE id::text IN(SELECT row_id FROM cleanup_targets WHERE table_name='young_innovators_registrations');
DELETE FROM public.education_support_registrations WHERE id::text IN(SELECT row_id FROM cleanup_targets WHERE table_name='education_support_registrations');
DO $$ DECLARE t record; f text; BEGIN
FOR t IN SELECT * FROM cleanup_fingerprints WHERE table_name<>'auth.users' LOOP
EXECUTE format('SELECT md5(coalesce(string_agg(md5(to_jsonb(r)::text), %L ORDER BY md5(to_jsonb(r)::text)),%L)) FROM public.%I r WHERE NOT EXISTS(SELECT 1 FROM cleanup_targets c WHERE c.table_name=%L AND c.row_id=to_jsonb(r)->>%L)', '', '',t.table_name,t.table_name,'id') INTO f;
IF f IS DISTINCT FROM t.fingerprint THEN RAISE EXCEPTION 'Non-test records changed in %, rolling back',t.table_name; END IF;
END LOOP;
SELECT md5(coalesce(string_agg(md5(to_jsonb(r)::text),'' ORDER BY md5(to_jsonb(r)::text)),'')) INTO f FROM auth.users r;
IF f IS DISTINCT FROM (SELECT fingerprint FROM cleanup_fingerprints WHERE table_name='auth.users') THEN RAISE EXCEPTION 'Auth users changed, rolling back'; END IF;
END $$;