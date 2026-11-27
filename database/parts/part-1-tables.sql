-- PART 1 (Tables). Run this first, then part-2, part-3-rules and part-3-rules-permissions.
-- =====================================================================================
-- RILOYD — ONE-FILE UPDATE for your OWN database (safe for a database that already has data)
-- Paste the whole file in your database SQL editor and press Run once. Safe to run again.
--
-- What it does: brings the structure up to date with the app — tables, missing columns, rules (RLS),
-- functions, triggers and permissions. Buckets and starter settings are separate companions.
-- What it NEVER does: it never resets the database, never drops a table or column, never deletes or
-- changes your rows. Missing tables/columns are added; existing ones are left as they are.
-- Access rules (policies) and automatic actions (triggers) are replaced with the app's current
-- version, so old, looser rules do not stay behind.
--
-- Before running: Database -> Extensions -> enable pg_cron (optional, for the 20-minute
-- "remove your zero" reminder). Generated from the live app database structure (no data inside).
-- =====================================================================================

-- Structure exported on 2026-11-26; 227 tables and 462 functions.
-- ===== 1) Extensions =====
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;
DO $x$ BEGIN CREATE EXTENSION IF NOT EXISTS pg_net; EXCEPTION WHEN others THEN RAISE WARNING 'pg_net not available: %', SQLERRM; END $x$;
DO $x$ BEGIN CREATE EXTENSION IF NOT EXISTS pg_cron; EXCEPTION WHEN others THEN RAISE WARNING 'pg_cron not enabled (optional): %', SQLERRM; END $x$;

-- ===== 2) Role list (own step, so new values can be used below) =====
BEGIN;
SET LOCAL client_min_messages = warning;
DO $x$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public' AND t.typname='app_role') THEN CREATE TYPE public.app_role AS ENUM ('admin', 'moderator', 'user'); END IF; END $x$;
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'admin';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'moderator';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'user';
COMMIT;

BEGIN;
SET LOCAL check_function_bodies = off;
SET LOCAL client_min_messages = warning;

-- ===== 3) Number sequences =====
CREATE SEQUENCE IF NOT EXISTS public.crm_customer_code_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1;
CREATE SEQUENCE IF NOT EXISTS public.crm_ticket_code_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1;
CREATE SEQUENCE IF NOT EXISTS public.education_ack_serial AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1;
CREATE SEQUENCE IF NOT EXISTS public.sheet_mirror_queue_id_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1;
CREATE SEQUENCE IF NOT EXISTS public.volunteer_number_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1;
CREATE SEQUENCE IF NOT EXISTS public.volunteer_withdrawal_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1;
CREATE SEQUENCE IF NOT EXISTS public.volunteer_ticket_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1;
CREATE SEQUENCE IF NOT EXISTS public.fin_ref_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1;
CREATE SEQUENCE IF NOT EXISTS public.crm_collection_ref_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1;
CREATE SEQUENCE IF NOT EXISTS public.deal_room_events_id_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1;
CREATE SEQUENCE IF NOT EXISTS public.visitor_form_links_id_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1;
CREATE SEQUENCE IF NOT EXISTS public.lead_claim_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1;
CREATE SEQUENCE IF NOT EXISTS public.employee_code_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1;
CREATE SEQUENCE IF NOT EXISTS public.mkt_campaign_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1;
CREATE SEQUENCE IF NOT EXISTS public.mkt_post_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1;
CREATE SEQUENCE IF NOT EXISTS public.inv_investor_code_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 10021;
CREATE SEQUENCE IF NOT EXISTS public.inv_deal_code_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1;

-- ===== 4) Tables (created when missing) and missing columns (added, never removed) =====
CREATE TABLE IF NOT EXISTS public._schema_load (
  part text NOT NULL,
  req_id bigint,
  body text
);
GRANT ALL ON public._schema_load TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public._schema_load TO authenticated;
ALTER TABLE public._schema_load ADD COLUMN IF NOT EXISTS part text;
ALTER TABLE public._schema_load ADD COLUMN IF NOT EXISTS req_id bigint;
ALTER TABLE public._schema_load ADD COLUMN IF NOT EXISTS body text;
CREATE TABLE IF NOT EXISTS public.account_signup_requests (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  email text,
  user_type text NOT NULL,
  full_name text DEFAULT ''::text NOT NULL,
  phone text,
  referral_code text,
  mapped_staff_id uuid,
  staff_status text DEFAULT 'not_needed'::text NOT NULL,
  staff_note text,
  staff_decided_at timestamp with time zone,
  admin_status text DEFAULT 'pending'::text NOT NULL,
  admin_note text,
  admin_decided_by uuid,
  admin_decided_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  investment_amount numeric
);
GRANT ALL ON public.account_signup_requests TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.account_signup_requests TO authenticated;
ALTER TABLE public.account_signup_requests ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.account_signup_requests ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.account_signup_requests ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.account_signup_requests ADD COLUMN IF NOT EXISTS user_type text;
ALTER TABLE public.account_signup_requests ADD COLUMN IF NOT EXISTS full_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.account_signup_requests ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE public.account_signup_requests ADD COLUMN IF NOT EXISTS referral_code text;
ALTER TABLE public.account_signup_requests ADD COLUMN IF NOT EXISTS mapped_staff_id uuid;
ALTER TABLE public.account_signup_requests ADD COLUMN IF NOT EXISTS staff_status text DEFAULT 'not_needed'::text NOT NULL;
ALTER TABLE public.account_signup_requests ADD COLUMN IF NOT EXISTS staff_note text;
ALTER TABLE public.account_signup_requests ADD COLUMN IF NOT EXISTS staff_decided_at timestamp with time zone;
ALTER TABLE public.account_signup_requests ADD COLUMN IF NOT EXISTS admin_status text DEFAULT 'pending'::text NOT NULL;
ALTER TABLE public.account_signup_requests ADD COLUMN IF NOT EXISTS admin_note text;
ALTER TABLE public.account_signup_requests ADD COLUMN IF NOT EXISTS admin_decided_by uuid;
ALTER TABLE public.account_signup_requests ADD COLUMN IF NOT EXISTS admin_decided_at timestamp with time zone;
ALTER TABLE public.account_signup_requests ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.account_signup_requests ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.account_signup_requests ADD COLUMN IF NOT EXISTS investment_amount numeric;
CREATE TABLE IF NOT EXISTS public.ack_form_counters (
  form_code text NOT NULL,
  form_name text NOT NULL,
  last_serial integer DEFAULT 0 NOT NULL
);
GRANT ALL ON public.ack_form_counters TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ack_form_counters TO authenticated;
ALTER TABLE public.ack_form_counters ADD COLUMN IF NOT EXISTS form_code text;
ALTER TABLE public.ack_form_counters ADD COLUMN IF NOT EXISTS form_name text;
ALTER TABLE public.ack_form_counters ADD COLUMN IF NOT EXISTS last_serial integer DEFAULT 0 NOT NULL;
CREATE TABLE IF NOT EXISTS public.admin_people_mapping (
  kind text NOT NULL,
  person_id text NOT NULL,
  rm_user_id uuid,
  bde_user_id uuid,
  note text,
  updated_by uuid DEFAULT auth.uid(),
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.admin_people_mapping TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_people_mapping TO authenticated;
ALTER TABLE public.admin_people_mapping ADD COLUMN IF NOT EXISTS kind text;
ALTER TABLE public.admin_people_mapping ADD COLUMN IF NOT EXISTS person_id text;
ALTER TABLE public.admin_people_mapping ADD COLUMN IF NOT EXISTS rm_user_id uuid;
ALTER TABLE public.admin_people_mapping ADD COLUMN IF NOT EXISTS bde_user_id uuid;
ALTER TABLE public.admin_people_mapping ADD COLUMN IF NOT EXISTS note text;
ALTER TABLE public.admin_people_mapping ADD COLUMN IF NOT EXISTS updated_by uuid DEFAULT auth.uid();
ALTER TABLE public.admin_people_mapping ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.admin_people_mapping ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.admin_people_mapping_log (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  kind text NOT NULL,
  person_id text NOT NULL,
  old_rm uuid,
  new_rm uuid,
  old_bde uuid,
  new_bde uuid,
  note text,
  changed_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.admin_people_mapping_log TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_people_mapping_log TO authenticated;
ALTER TABLE public.admin_people_mapping_log ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.admin_people_mapping_log ADD COLUMN IF NOT EXISTS kind text;
ALTER TABLE public.admin_people_mapping_log ADD COLUMN IF NOT EXISTS person_id text;
ALTER TABLE public.admin_people_mapping_log ADD COLUMN IF NOT EXISTS old_rm uuid;
ALTER TABLE public.admin_people_mapping_log ADD COLUMN IF NOT EXISTS new_rm uuid;
ALTER TABLE public.admin_people_mapping_log ADD COLUMN IF NOT EXISTS old_bde uuid;
ALTER TABLE public.admin_people_mapping_log ADD COLUMN IF NOT EXISTS new_bde uuid;
ALTER TABLE public.admin_people_mapping_log ADD COLUMN IF NOT EXISTS note text;
ALTER TABLE public.admin_people_mapping_log ADD COLUMN IF NOT EXISTS changed_by uuid;
ALTER TABLE public.admin_people_mapping_log ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.admin_view_as_log (
  admin_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  expires_at timestamp with time zone DEFAULT (now() + '00:15:00'::interval) NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  reason text NOT NULL,
  target_id uuid NOT NULL
);
GRANT ALL ON public.admin_view_as_log TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_view_as_log TO authenticated;
ALTER TABLE public.admin_view_as_log ADD COLUMN IF NOT EXISTS admin_id uuid;
ALTER TABLE public.admin_view_as_log ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.admin_view_as_log ADD COLUMN IF NOT EXISTS expires_at timestamp with time zone DEFAULT (now() + '00:15:00'::interval) NOT NULL;
ALTER TABLE public.admin_view_as_log ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.admin_view_as_log ADD COLUMN IF NOT EXISTS reason text;
ALTER TABLE public.admin_view_as_log ADD COLUMN IF NOT EXISTS target_id uuid;
CREATE TABLE IF NOT EXISTS public.attendance_records (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  day date NOT NULL,
  status text DEFAULT 'present'::text NOT NULL,
  check_in timestamp with time zone,
  check_out timestamp with time zone,
  note text DEFAULT ''::text NOT NULL,
  request_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.attendance_records TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.attendance_records TO authenticated;
ALTER TABLE public.attendance_records ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.attendance_records ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.attendance_records ADD COLUMN IF NOT EXISTS day date;
ALTER TABLE public.attendance_records ADD COLUMN IF NOT EXISTS status text DEFAULT 'present'::text NOT NULL;
ALTER TABLE public.attendance_records ADD COLUMN IF NOT EXISTS check_in timestamp with time zone;
ALTER TABLE public.attendance_records ADD COLUMN IF NOT EXISTS check_out timestamp with time zone;
ALTER TABLE public.attendance_records ADD COLUMN IF NOT EXISTS note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.attendance_records ADD COLUMN IF NOT EXISTS request_id uuid;
ALTER TABLE public.attendance_records ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.attendance_records ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  actor_id uuid,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id text DEFAULT ''::text NOT NULL,
  details jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.audit_logs TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.audit_logs TO authenticated;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS actor_id uuid;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS action text;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS entity text;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS entity_id text DEFAULT ''::text NOT NULL;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS details jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.c_critical_write_context (
  tx bigint NOT NULL,
  actor uuid NOT NULL
);
GRANT ALL ON public.c_critical_write_context TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.c_critical_write_context TO authenticated;
ALTER TABLE public.c_critical_write_context ADD COLUMN IF NOT EXISTS tx bigint;
ALTER TABLE public.c_critical_write_context ADD COLUMN IF NOT EXISTS actor uuid;
CREATE TABLE IF NOT EXISTS public.company_policies (
  active boolean DEFAULT true NOT NULL,
  body text NOT NULL,
  created_by uuid,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  title text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  version numeric DEFAULT 1 NOT NULL
);
GRANT ALL ON public.company_policies TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.company_policies TO authenticated;
ALTER TABLE public.company_policies ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.company_policies ADD COLUMN IF NOT EXISTS body text;
ALTER TABLE public.company_policies ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.company_policies ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.company_policies ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.company_policies ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.company_policies ADD COLUMN IF NOT EXISTS version numeric DEFAULT 1 NOT NULL;
CREATE TABLE IF NOT EXISTS public.contact_submissions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  name text NOT NULL,
  email text NOT NULL,
  phone text NOT NULL,
  service text NOT NULL,
  industry text NOT NULL,
  message text NOT NULL,
  status text DEFAULT 'new'::text NOT NULL,
  admin_notes text DEFAULT ''::text NOT NULL,
  coordinator_code text,
  coordinator_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  ack_number text DEFAULT ''::text NOT NULL,
  enquiry_kind text DEFAULT 'contact'::text NOT NULL
);
GRANT ALL ON public.contact_submissions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contact_submissions TO authenticated;
ALTER TABLE public.contact_submissions ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.contact_submissions ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.contact_submissions ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.contact_submissions ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE public.contact_submissions ADD COLUMN IF NOT EXISTS service text;
ALTER TABLE public.contact_submissions ADD COLUMN IF NOT EXISTS industry text;
ALTER TABLE public.contact_submissions ADD COLUMN IF NOT EXISTS message text;
ALTER TABLE public.contact_submissions ADD COLUMN IF NOT EXISTS status text DEFAULT 'new'::text NOT NULL;
ALTER TABLE public.contact_submissions ADD COLUMN IF NOT EXISTS admin_notes text DEFAULT ''::text NOT NULL;
ALTER TABLE public.contact_submissions ADD COLUMN IF NOT EXISTS coordinator_code text;
ALTER TABLE public.contact_submissions ADD COLUMN IF NOT EXISTS coordinator_id uuid;
ALTER TABLE public.contact_submissions ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.contact_submissions ADD COLUMN IF NOT EXISTS ack_number text DEFAULT ''::text NOT NULL;
ALTER TABLE public.contact_submissions ADD COLUMN IF NOT EXISTS enquiry_kind text DEFAULT 'contact'::text NOT NULL;
CREATE TABLE IF NOT EXISTS public.coordinators (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  full_name text NOT NULL,
  referral_code text NOT NULL,
  phone text DEFAULT ''::text NOT NULL,
  email text DEFAULT ''::text NOT NULL,
  city text DEFAULT ''::text NOT NULL,
  notes text DEFAULT ''::text NOT NULL,
  active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.coordinators TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coordinators TO authenticated;
ALTER TABLE public.coordinators ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.coordinators ADD COLUMN IF NOT EXISTS full_name text;
ALTER TABLE public.coordinators ADD COLUMN IF NOT EXISTS referral_code text;
ALTER TABLE public.coordinators ADD COLUMN IF NOT EXISTS phone text DEFAULT ''::text NOT NULL;
ALTER TABLE public.coordinators ADD COLUMN IF NOT EXISTS email text DEFAULT ''::text NOT NULL;
ALTER TABLE public.coordinators ADD COLUMN IF NOT EXISTS city text DEFAULT ''::text NOT NULL;
ALTER TABLE public.coordinators ADD COLUMN IF NOT EXISTS notes text DEFAULT ''::text NOT NULL;
ALTER TABLE public.coordinators ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.coordinators ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.country_logos (
  country text NOT NULL,
  theme text NOT NULL,
  file_path text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.country_logos TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.country_logos TO authenticated;
ALTER TABLE public.country_logos ADD COLUMN IF NOT EXISTS country text;
ALTER TABLE public.country_logos ADD COLUMN IF NOT EXISTS theme text;
ALTER TABLE public.country_logos ADD COLUMN IF NOT EXISTS file_path text;
ALTER TABLE public.country_logos ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.country_programme_fees (
  country text NOT NULL,
  currency text NOT NULL,
  amount integer,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.country_programme_fees TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.country_programme_fees TO authenticated;
ALTER TABLE public.country_programme_fees ADD COLUMN IF NOT EXISTS country text;
ALTER TABLE public.country_programme_fees ADD COLUMN IF NOT EXISTS currency text;
ALTER TABLE public.country_programme_fees ADD COLUMN IF NOT EXISTS amount integer;
ALTER TABLE public.country_programme_fees ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.critical_changes (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  code text DEFAULT ('CHG-'::text || upper(substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 16))) NOT NULL,
  kind text NOT NULL,
  target text NOT NULL,
  payload jsonb NOT NULL,
  current jsonb DEFAULT '{}'::jsonb NOT NULL,
  summary text DEFAULT ''::text NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  requested_by uuid NOT NULL,
  requested_at timestamp with time zone DEFAULT now() NOT NULL,
  decided_by uuid,
  decided_at timestamp with time zone,
  note text DEFAULT ''::text NOT NULL,
  revoked_by uuid,
  revoked_at timestamp with time zone
);
GRANT ALL ON public.critical_changes TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.critical_changes TO authenticated;
ALTER TABLE public.critical_changes ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.critical_changes ADD COLUMN IF NOT EXISTS code text DEFAULT ('CHG-'::text || upper(substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 16))) NOT NULL;
ALTER TABLE public.critical_changes ADD COLUMN IF NOT EXISTS kind text;
ALTER TABLE public.critical_changes ADD COLUMN IF NOT EXISTS target text;
ALTER TABLE public.critical_changes ADD COLUMN IF NOT EXISTS payload jsonb;
ALTER TABLE public.critical_changes ADD COLUMN IF NOT EXISTS current jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.critical_changes ADD COLUMN IF NOT EXISTS summary text DEFAULT ''::text NOT NULL;
ALTER TABLE public.critical_changes ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending'::text NOT NULL;
ALTER TABLE public.critical_changes ADD COLUMN IF NOT EXISTS requested_by uuid;
ALTER TABLE public.critical_changes ADD COLUMN IF NOT EXISTS requested_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.critical_changes ADD COLUMN IF NOT EXISTS decided_by uuid;
ALTER TABLE public.critical_changes ADD COLUMN IF NOT EXISTS decided_at timestamp with time zone;
ALTER TABLE public.critical_changes ADD COLUMN IF NOT EXISTS note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.critical_changes ADD COLUMN IF NOT EXISTS revoked_by uuid;
ALTER TABLE public.critical_changes ADD COLUMN IF NOT EXISTS revoked_at timestamp with time zone;
CREATE TABLE IF NOT EXISTS public.crm_activities (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  owner_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  lead_id uuid,
  ticket_id uuid,
  kind text NOT NULL,
  body text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.crm_activities TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_activities TO authenticated;
ALTER TABLE public.crm_activities ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.crm_activities ADD COLUMN IF NOT EXISTS owner_id uuid;
ALTER TABLE public.crm_activities ADD COLUMN IF NOT EXISTS actor_id uuid;
ALTER TABLE public.crm_activities ADD COLUMN IF NOT EXISTS lead_id uuid;
ALTER TABLE public.crm_activities ADD COLUMN IF NOT EXISTS ticket_id uuid;
ALTER TABLE public.crm_activities ADD COLUMN IF NOT EXISTS kind text;
ALTER TABLE public.crm_activities ADD COLUMN IF NOT EXISTS body text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_activities ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.crm_coaching_notes (
  acknowledged_at timestamp with time zone,
  action_items text DEFAULT ''::text NOT NULL,
  coach_id uuid DEFAULT auth.uid() NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  employee_id uuid NOT NULL,
  follow_up_date date,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  kind text DEFAULT 'coaching'::text NOT NULL,
  notes text DEFAULT ''::text NOT NULL,
  session_date date DEFAULT CURRENT_DATE NOT NULL,
  topic text NOT NULL
);
GRANT ALL ON public.crm_coaching_notes TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_coaching_notes TO authenticated;
ALTER TABLE public.crm_coaching_notes ADD COLUMN IF NOT EXISTS acknowledged_at timestamp with time zone;
ALTER TABLE public.crm_coaching_notes ADD COLUMN IF NOT EXISTS action_items text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_coaching_notes ADD COLUMN IF NOT EXISTS coach_id uuid DEFAULT auth.uid() NOT NULL;
ALTER TABLE public.crm_coaching_notes ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.crm_coaching_notes ADD COLUMN IF NOT EXISTS employee_id uuid;
ALTER TABLE public.crm_coaching_notes ADD COLUMN IF NOT EXISTS follow_up_date date;
ALTER TABLE public.crm_coaching_notes ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.crm_coaching_notes ADD COLUMN IF NOT EXISTS kind text DEFAULT 'coaching'::text NOT NULL;
ALTER TABLE public.crm_coaching_notes ADD COLUMN IF NOT EXISTS notes text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_coaching_notes ADD COLUMN IF NOT EXISTS session_date date DEFAULT CURRENT_DATE NOT NULL;
ALTER TABLE public.crm_coaching_notes ADD COLUMN IF NOT EXISTS topic text;
CREATE TABLE IF NOT EXISTS public.crm_collections (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  code text NOT NULL,
  lead_id uuid,
  owner_id uuid NOT NULL,
  amount numeric(18,2) NOT NULL,
  collected_on date NOT NULL,
  mode text NOT NULL,
  reference text DEFAULT ''::text NOT NULL,
  payer_name text DEFAULT ''::text NOT NULL,
  note text DEFAULT ''::text NOT NULL,
  status text DEFAULT 'unverified'::text NOT NULL,
  recorded_by uuid DEFAULT auth.uid() NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  verified_by uuid,
  verified_at timestamp with time zone,
  verify_note text DEFAULT ''::text NOT NULL,
  form_source text,
  form_record_id uuid,
  bank_reference text DEFAULT ''::text NOT NULL
);
GRANT ALL ON public.crm_collections TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_collections TO authenticated;
ALTER TABLE public.crm_collections ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.crm_collections ADD COLUMN IF NOT EXISTS code text;
ALTER TABLE public.crm_collections ADD COLUMN IF NOT EXISTS lead_id uuid;
ALTER TABLE public.crm_collections ADD COLUMN IF NOT EXISTS owner_id uuid;
ALTER TABLE public.crm_collections ADD COLUMN IF NOT EXISTS amount numeric(18,2);
ALTER TABLE public.crm_collections ADD COLUMN IF NOT EXISTS collected_on date;
ALTER TABLE public.crm_collections ADD COLUMN IF NOT EXISTS mode text;
ALTER TABLE public.crm_collections ADD COLUMN IF NOT EXISTS reference text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_collections ADD COLUMN IF NOT EXISTS payer_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_collections ADD COLUMN IF NOT EXISTS note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_collections ADD COLUMN IF NOT EXISTS status text DEFAULT 'unverified'::text NOT NULL;
ALTER TABLE public.crm_collections ADD COLUMN IF NOT EXISTS recorded_by uuid DEFAULT auth.uid() NOT NULL;
ALTER TABLE public.crm_collections ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.crm_collections ADD COLUMN IF NOT EXISTS verified_by uuid;
ALTER TABLE public.crm_collections ADD COLUMN IF NOT EXISTS verified_at timestamp with time zone;
ALTER TABLE public.crm_collections ADD COLUMN IF NOT EXISTS verify_note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_collections ADD COLUMN IF NOT EXISTS form_source text;
ALTER TABLE public.crm_collections ADD COLUMN IF NOT EXISTS form_record_id uuid;
ALTER TABLE public.crm_collections ADD COLUMN IF NOT EXISTS bank_reference text DEFAULT ''::text NOT NULL;
CREATE TABLE IF NOT EXISTS public.crm_contact_categories (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  owner_id uuid DEFAULT auth.uid() NOT NULL,
  name text NOT NULL,
  color text DEFAULT 'blue'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.crm_contact_categories TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_contact_categories TO authenticated;
ALTER TABLE public.crm_contact_categories ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.crm_contact_categories ADD COLUMN IF NOT EXISTS owner_id uuid DEFAULT auth.uid() NOT NULL;
ALTER TABLE public.crm_contact_categories ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.crm_contact_categories ADD COLUMN IF NOT EXISTS color text DEFAULT 'blue'::text NOT NULL;
ALTER TABLE public.crm_contact_categories ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.crm_customers (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  customer_code text NOT NULL,
  full_name text NOT NULL,
  email text DEFAULT ''::text NOT NULL,
  phone text DEFAULT ''::text NOT NULL,
  company text DEFAULT ''::text NOT NULL,
  acknowledgement text,
  owner_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.crm_customers TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_customers TO authenticated;
ALTER TABLE public.crm_customers ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.crm_customers ADD COLUMN IF NOT EXISTS customer_code text;
ALTER TABLE public.crm_customers ADD COLUMN IF NOT EXISTS full_name text;
ALTER TABLE public.crm_customers ADD COLUMN IF NOT EXISTS email text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_customers ADD COLUMN IF NOT EXISTS phone text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_customers ADD COLUMN IF NOT EXISTS company text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_customers ADD COLUMN IF NOT EXISTS acknowledgement text;
ALTER TABLE public.crm_customers ADD COLUMN IF NOT EXISTS owner_id uuid;
ALTER TABLE public.crm_customers ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.crm_daily_reports (
  blockers text DEFAULT ''::text NOT NULL,
  calls integer DEFAULT 0 NOT NULL,
  collected numeric DEFAULT 0 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  follow_ups_done integer DEFAULT 0 NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  meetings integer DEFAULT 0 NOT NULL,
  new_leads integer DEFAULT 0 NOT NULL,
  owner_id uuid NOT NULL,
  plan_tomorrow text DEFAULT ''::text NOT NULL,
  report_date date NOT NULL,
  review_note text DEFAULT ''::text NOT NULL,
  reviewed_at timestamp with time zone,
  reviewed_by uuid,
  status text DEFAULT 'submitted'::text NOT NULL,
  summary text DEFAULT ''::text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  won_deals integer DEFAULT 0 NOT NULL
);
GRANT ALL ON public.crm_daily_reports TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_daily_reports TO authenticated;
ALTER TABLE public.crm_daily_reports ADD COLUMN IF NOT EXISTS blockers text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_daily_reports ADD COLUMN IF NOT EXISTS calls integer DEFAULT 0 NOT NULL;
ALTER TABLE public.crm_daily_reports ADD COLUMN IF NOT EXISTS collected numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.crm_daily_reports ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.crm_daily_reports ADD COLUMN IF NOT EXISTS follow_ups_done integer DEFAULT 0 NOT NULL;
ALTER TABLE public.crm_daily_reports ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.crm_daily_reports ADD COLUMN IF NOT EXISTS meetings integer DEFAULT 0 NOT NULL;
ALTER TABLE public.crm_daily_reports ADD COLUMN IF NOT EXISTS new_leads integer DEFAULT 0 NOT NULL;
ALTER TABLE public.crm_daily_reports ADD COLUMN IF NOT EXISTS owner_id uuid;
ALTER TABLE public.crm_daily_reports ADD COLUMN IF NOT EXISTS plan_tomorrow text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_daily_reports ADD COLUMN IF NOT EXISTS report_date date;
ALTER TABLE public.crm_daily_reports ADD COLUMN IF NOT EXISTS review_note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_daily_reports ADD COLUMN IF NOT EXISTS reviewed_at timestamp with time zone;
ALTER TABLE public.crm_daily_reports ADD COLUMN IF NOT EXISTS reviewed_by uuid;
ALTER TABLE public.crm_daily_reports ADD COLUMN IF NOT EXISTS status text DEFAULT 'submitted'::text NOT NULL;
ALTER TABLE public.crm_daily_reports ADD COLUMN IF NOT EXISTS summary text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_daily_reports ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.crm_daily_reports ADD COLUMN IF NOT EXISTS won_deals integer DEFAULT 0 NOT NULL;
CREATE TABLE IF NOT EXISTS public.crm_dashboard_layouts (
  user_id uuid NOT NULL,
  widgets text[] DEFAULT '{}'::text[] NOT NULL,
  open_on_login boolean DEFAULT false NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.crm_dashboard_layouts TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_dashboard_layouts TO authenticated;
ALTER TABLE public.crm_dashboard_layouts ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.crm_dashboard_layouts ADD COLUMN IF NOT EXISTS widgets text[] DEFAULT '{}'::text[] NOT NULL;
ALTER TABLE public.crm_dashboard_layouts ADD COLUMN IF NOT EXISTS open_on_login boolean DEFAULT false NOT NULL;
ALTER TABLE public.crm_dashboard_layouts ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.crm_documents (
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  customer_id uuid NOT NULL,
  doc_type text DEFAULT 'other'::text NOT NULL,
  file_name text NOT NULL,
  file_path text NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  lead_id uuid,
  note text DEFAULT ''::text NOT NULL,
  owner_id uuid,
  uploaded_by uuid DEFAULT auth.uid() NOT NULL
);
GRANT ALL ON public.crm_documents TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_documents TO authenticated;
ALTER TABLE public.crm_documents ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.crm_documents ADD COLUMN IF NOT EXISTS customer_id uuid;
ALTER TABLE public.crm_documents ADD COLUMN IF NOT EXISTS doc_type text DEFAULT 'other'::text NOT NULL;
ALTER TABLE public.crm_documents ADD COLUMN IF NOT EXISTS file_name text;
ALTER TABLE public.crm_documents ADD COLUMN IF NOT EXISTS file_path text;
ALTER TABLE public.crm_documents ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.crm_documents ADD COLUMN IF NOT EXISTS lead_id uuid;
ALTER TABLE public.crm_documents ADD COLUMN IF NOT EXISTS note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_documents ADD COLUMN IF NOT EXISTS owner_id uuid;
ALTER TABLE public.crm_documents ADD COLUMN IF NOT EXISTS uploaded_by uuid DEFAULT auth.uid() NOT NULL;
CREATE TABLE IF NOT EXISTS public.crm_employee_profiles (
  user_id uuid NOT NULL,
  employee_code text NOT NULL,
  full_name text NOT NULL,
  phone text DEFAULT ''::text NOT NULL,
  designation text DEFAULT ''::text NOT NULL,
  photo_url text,
  joining_date date DEFAULT CURRENT_DATE NOT NULL
);
GRANT ALL ON public.crm_employee_profiles TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_employee_profiles TO authenticated;
ALTER TABLE public.crm_employee_profiles ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.crm_employee_profiles ADD COLUMN IF NOT EXISTS employee_code text;
ALTER TABLE public.crm_employee_profiles ADD COLUMN IF NOT EXISTS full_name text;
ALTER TABLE public.crm_employee_profiles ADD COLUMN IF NOT EXISTS phone text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_employee_profiles ADD COLUMN IF NOT EXISTS designation text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_employee_profiles ADD COLUMN IF NOT EXISTS photo_url text;
ALTER TABLE public.crm_employee_profiles ADD COLUMN IF NOT EXISTS joining_date date DEFAULT CURRENT_DATE NOT NULL;
CREATE TABLE IF NOT EXISTS public.crm_incentive_plans (
  role text NOT NULL,
  slabs jsonb DEFAULT '[]'::jsonb NOT NULL,
  active boolean DEFAULT false NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_by uuid DEFAULT auth.uid()
);
GRANT ALL ON public.crm_incentive_plans TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_incentive_plans TO authenticated;
ALTER TABLE public.crm_incentive_plans ADD COLUMN IF NOT EXISTS role text;
ALTER TABLE public.crm_incentive_plans ADD COLUMN IF NOT EXISTS slabs jsonb DEFAULT '[]'::jsonb NOT NULL;
ALTER TABLE public.crm_incentive_plans ADD COLUMN IF NOT EXISTS active boolean DEFAULT false NOT NULL;
ALTER TABLE public.crm_incentive_plans ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.crm_incentive_plans ADD COLUMN IF NOT EXISTS updated_by uuid DEFAULT auth.uid();
CREATE TABLE IF NOT EXISTS public.crm_lead_ai_summaries (
  lead_id uuid NOT NULL,
  status text DEFAULT 'done'::text NOT NULL,
  summary text DEFAULT ''::text NOT NULL,
  priority text,
  reason text DEFAULT ''::text NOT NULL,
  next_step text DEFAULT ''::text NOT NULL,
  model text DEFAULT ''::text NOT NULL,
  error text DEFAULT ''::text NOT NULL,
  attempts integer DEFAULT 0 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.crm_lead_ai_summaries TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_lead_ai_summaries TO authenticated;
ALTER TABLE public.crm_lead_ai_summaries ADD COLUMN IF NOT EXISTS lead_id uuid;
ALTER TABLE public.crm_lead_ai_summaries ADD COLUMN IF NOT EXISTS status text DEFAULT 'done'::text NOT NULL;
ALTER TABLE public.crm_lead_ai_summaries ADD COLUMN IF NOT EXISTS summary text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_lead_ai_summaries ADD COLUMN IF NOT EXISTS priority text;
ALTER TABLE public.crm_lead_ai_summaries ADD COLUMN IF NOT EXISTS reason text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_lead_ai_summaries ADD COLUMN IF NOT EXISTS next_step text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_lead_ai_summaries ADD COLUMN IF NOT EXISTS model text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_lead_ai_summaries ADD COLUMN IF NOT EXISTS error text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_lead_ai_summaries ADD COLUMN IF NOT EXISTS attempts integer DEFAULT 0 NOT NULL;
ALTER TABLE public.crm_lead_ai_summaries ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.crm_lead_ai_summaries ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.crm_lead_assignments (
  changed_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  from_owner uuid,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  lead_id uuid NOT NULL,
  reason text DEFAULT ''::text NOT NULL,
  to_owner uuid
);
GRANT ALL ON public.crm_lead_assignments TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_lead_assignments TO authenticated;
ALTER TABLE public.crm_lead_assignments ADD COLUMN IF NOT EXISTS changed_by uuid;
ALTER TABLE public.crm_lead_assignments ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.crm_lead_assignments ADD COLUMN IF NOT EXISTS from_owner uuid;
ALTER TABLE public.crm_lead_assignments ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.crm_lead_assignments ADD COLUMN IF NOT EXISTS lead_id uuid;
ALTER TABLE public.crm_lead_assignments ADD COLUMN IF NOT EXISTS reason text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_lead_assignments ADD COLUMN IF NOT EXISTS to_owner uuid;
CREATE TABLE IF NOT EXISTS public.crm_lead_claims (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  ticket_no text NOT NULL,
  lead_id uuid NOT NULL,
  claimant_id uuid NOT NULL,
  proof_note text DEFAULT ''::text NOT NULL,
  proof_path text,
  status text DEFAULT 'pending'::text NOT NULL,
  decided_by uuid,
  decided_at timestamp with time zone,
  decision_note text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.crm_lead_claims TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_lead_claims TO authenticated;
ALTER TABLE public.crm_lead_claims ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.crm_lead_claims ADD COLUMN IF NOT EXISTS ticket_no text;
ALTER TABLE public.crm_lead_claims ADD COLUMN IF NOT EXISTS lead_id uuid;
ALTER TABLE public.crm_lead_claims ADD COLUMN IF NOT EXISTS claimant_id uuid;
ALTER TABLE public.crm_lead_claims ADD COLUMN IF NOT EXISTS proof_note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_lead_claims ADD COLUMN IF NOT EXISTS proof_path text;
ALTER TABLE public.crm_lead_claims ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending'::text NOT NULL;
ALTER TABLE public.crm_lead_claims ADD COLUMN IF NOT EXISTS decided_by uuid;
ALTER TABLE public.crm_lead_claims ADD COLUMN IF NOT EXISTS decided_at timestamp with time zone;
ALTER TABLE public.crm_lead_claims ADD COLUMN IF NOT EXISTS decision_note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_lead_claims ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.crm_lead_contact_tags (
  owner_id uuid DEFAULT auth.uid() NOT NULL,
  customer_id uuid NOT NULL,
  category_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.crm_lead_contact_tags TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_lead_contact_tags TO authenticated;
ALTER TABLE public.crm_lead_contact_tags ADD COLUMN IF NOT EXISTS owner_id uuid DEFAULT auth.uid() NOT NULL;
ALTER TABLE public.crm_lead_contact_tags ADD COLUMN IF NOT EXISTS customer_id uuid;
ALTER TABLE public.crm_lead_contact_tags ADD COLUMN IF NOT EXISTS category_id uuid;
ALTER TABLE public.crm_lead_contact_tags ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.crm_leads (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  customer_id uuid NOT NULL,
  title text NOT NULL,
  stage text DEFAULT 'new'::text NOT NULL,
  amount numeric DEFAULT 0 NOT NULL,
  source text DEFAULT 'manual'::text NOT NULL,
  source_id uuid,
  owner_id uuid,
  next_follow_up date,
  notes text DEFAULT ''::text NOT NULL,
  referral_code text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  support_intake_pending boolean DEFAULT false NOT NULL,
  campaign_id uuid,
  website_lead_at timestamp with time zone
);
GRANT ALL ON public.crm_leads TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_leads TO authenticated;
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS customer_id uuid;
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS stage text DEFAULT 'new'::text NOT NULL;
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS amount numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS source text DEFAULT 'manual'::text NOT NULL;
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS source_id uuid;
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS owner_id uuid;
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS next_follow_up date;
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS notes text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS referral_code text;
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS support_intake_pending boolean DEFAULT false NOT NULL;
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS campaign_id uuid;
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS website_lead_at timestamp with time zone;
CREATE TABLE IF NOT EXISTS public.crm_manufacturers (
  capacity text DEFAULT ''::text NOT NULL,
  certifications text DEFAULT ''::text NOT NULL,
  company text NOT NULL,
  contact_name text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  factory_address text DEFAULT ''::text NOT NULL,
  gstin text DEFAULT ''::text NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  kyc_status text DEFAULT 'pending'::text NOT NULL,
  machinery text DEFAULT ''::text NOT NULL,
  notes text DEFAULT ''::text NOT NULL,
  owner_id uuid DEFAULT auth.uid() NOT NULL,
  phone text DEFAULT ''::text NOT NULL,
  products text DEFAULT ''::text NOT NULL,
  stage text DEFAULT 'new'::text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.crm_manufacturers TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_manufacturers TO authenticated;
ALTER TABLE public.crm_manufacturers ADD COLUMN IF NOT EXISTS capacity text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_manufacturers ADD COLUMN IF NOT EXISTS certifications text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_manufacturers ADD COLUMN IF NOT EXISTS company text;
ALTER TABLE public.crm_manufacturers ADD COLUMN IF NOT EXISTS contact_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_manufacturers ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.crm_manufacturers ADD COLUMN IF NOT EXISTS factory_address text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_manufacturers ADD COLUMN IF NOT EXISTS gstin text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_manufacturers ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.crm_manufacturers ADD COLUMN IF NOT EXISTS kyc_status text DEFAULT 'pending'::text NOT NULL;
ALTER TABLE public.crm_manufacturers ADD COLUMN IF NOT EXISTS machinery text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_manufacturers ADD COLUMN IF NOT EXISTS notes text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_manufacturers ADD COLUMN IF NOT EXISTS owner_id uuid DEFAULT auth.uid() NOT NULL;
ALTER TABLE public.crm_manufacturers ADD COLUMN IF NOT EXISTS phone text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_manufacturers ADD COLUMN IF NOT EXISTS products text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_manufacturers ADD COLUMN IF NOT EXISTS stage text DEFAULT 'new'::text NOT NULL;
ALTER TABLE public.crm_manufacturers ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.crm_memberships (
  user_id uuid NOT NULL,
  role text NOT NULL,
  manager_id uuid,
  active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  requested_by uuid,
  requested_at timestamp with time zone,
  verified_by uuid,
  verified_at timestamp with time zone,
  proposed_salary numeric
);
GRANT ALL ON public.crm_memberships TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_memberships TO authenticated;
ALTER TABLE public.crm_memberships ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.crm_memberships ADD COLUMN IF NOT EXISTS role text;
ALTER TABLE public.crm_memberships ADD COLUMN IF NOT EXISTS manager_id uuid;
ALTER TABLE public.crm_memberships ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.crm_memberships ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.crm_memberships ADD COLUMN IF NOT EXISTS requested_by uuid;
ALTER TABLE public.crm_memberships ADD COLUMN IF NOT EXISTS requested_at timestamp with time zone;
ALTER TABLE public.crm_memberships ADD COLUMN IF NOT EXISTS verified_by uuid;
ALTER TABLE public.crm_memberships ADD COLUMN IF NOT EXISTS verified_at timestamp with time zone;
ALTER TABLE public.crm_memberships ADD COLUMN IF NOT EXISTS proposed_salary numeric;
CREATE TABLE IF NOT EXISTS public.crm_my_contacts (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  owner_id uuid DEFAULT auth.uid() NOT NULL,
  full_name text NOT NULL,
  phone text DEFAULT ''::text NOT NULL,
  email text DEFAULT ''::text NOT NULL,
  company text DEFAULT ''::text NOT NULL,
  city text DEFAULT ''::text NOT NULL,
  notes text DEFAULT ''::text NOT NULL,
  category_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.crm_my_contacts TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_my_contacts TO authenticated;
ALTER TABLE public.crm_my_contacts ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.crm_my_contacts ADD COLUMN IF NOT EXISTS owner_id uuid DEFAULT auth.uid() NOT NULL;
ALTER TABLE public.crm_my_contacts ADD COLUMN IF NOT EXISTS full_name text;
ALTER TABLE public.crm_my_contacts ADD COLUMN IF NOT EXISTS phone text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_my_contacts ADD COLUMN IF NOT EXISTS email text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_my_contacts ADD COLUMN IF NOT EXISTS company text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_my_contacts ADD COLUMN IF NOT EXISTS city text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_my_contacts ADD COLUMN IF NOT EXISTS notes text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_my_contacts ADD COLUMN IF NOT EXISTS category_id uuid;
ALTER TABLE public.crm_my_contacts ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.crm_my_contacts ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.crm_pay_settings (
  id boolean DEFAULT true NOT NULL,
  collection_attendance boolean DEFAULT true NOT NULL,
  min_daily_collection numeric(12,2) DEFAULT 1 NOT NULL,
  work_start time without time zone DEFAULT '10:00:00'::time without time zone NOT NULL,
  zero_cutoff time without time zone DEFAULT '12:00:00'::time without time zone NOT NULL,
  nudge_every_minutes integer DEFAULT 20 NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_by uuid
);
GRANT ALL ON public.crm_pay_settings TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_pay_settings TO authenticated;
ALTER TABLE public.crm_pay_settings ADD COLUMN IF NOT EXISTS id boolean DEFAULT true NOT NULL;
ALTER TABLE public.crm_pay_settings ADD COLUMN IF NOT EXISTS collection_attendance boolean DEFAULT true NOT NULL;
ALTER TABLE public.crm_pay_settings ADD COLUMN IF NOT EXISTS min_daily_collection numeric(12,2) DEFAULT 1 NOT NULL;
ALTER TABLE public.crm_pay_settings ADD COLUMN IF NOT EXISTS work_start time without time zone DEFAULT '10:00:00'::time without time zone NOT NULL;
ALTER TABLE public.crm_pay_settings ADD COLUMN IF NOT EXISTS zero_cutoff time without time zone DEFAULT '12:00:00'::time without time zone NOT NULL;
ALTER TABLE public.crm_pay_settings ADD COLUMN IF NOT EXISTS nudge_every_minutes integer DEFAULT 20 NOT NULL;
ALTER TABLE public.crm_pay_settings ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.crm_pay_settings ADD COLUMN IF NOT EXISTS updated_by uuid;
CREATE TABLE IF NOT EXISTS public.crm_salary_rules (
  id boolean DEFAULT true NOT NULL,
  working_days integer DEFAULT 22 NOT NULL,
  target_multiple numeric(8,2) DEFAULT 23.75 NOT NULL,
  full_day_salary_multiple numeric(6,2) DEFAULT 2.5 NOT NULL,
  full_day_target_percent numeric(5,2) DEFAULT 12.5 NOT NULL,
  half_day_salary_multiple numeric(6,2) DEFAULT 1 NOT NULL,
  manager_min_team_percent numeric(5,2) DEFAULT 52.5 NOT NULL,
  volunteer_max_stipend numeric(12,2) DEFAULT 10000 NOT NULL,
  volunteer_target_multiple numeric(8,2) DEFAULT 10 NOT NULL,
  gates jsonb DEFAULT '{"SM": {"team": 75, "individual": 50}, "ASM": {"team": 65.5, "individual": 45}, "BDE": {"team": null, "individual": 20}, "BDM": {"team": 52.5, "individual": 30}, "SSM": {"team": 85, "individual": 60}, "JBDE": {"team": null, "individual": 20}}'::jsonb NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_by uuid
);
GRANT ALL ON public.crm_salary_rules TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_salary_rules TO authenticated;
ALTER TABLE public.crm_salary_rules ADD COLUMN IF NOT EXISTS id boolean DEFAULT true NOT NULL;
ALTER TABLE public.crm_salary_rules ADD COLUMN IF NOT EXISTS working_days integer DEFAULT 22 NOT NULL;
ALTER TABLE public.crm_salary_rules ADD COLUMN IF NOT EXISTS target_multiple numeric(8,2) DEFAULT 23.75 NOT NULL;
ALTER TABLE public.crm_salary_rules ADD COLUMN IF NOT EXISTS full_day_salary_multiple numeric(6,2) DEFAULT 2.5 NOT NULL;
ALTER TABLE public.crm_salary_rules ADD COLUMN IF NOT EXISTS full_day_target_percent numeric(5,2) DEFAULT 12.5 NOT NULL;
ALTER TABLE public.crm_salary_rules ADD COLUMN IF NOT EXISTS half_day_salary_multiple numeric(6,2) DEFAULT 1 NOT NULL;
ALTER TABLE public.crm_salary_rules ADD COLUMN IF NOT EXISTS manager_min_team_percent numeric(5,2) DEFAULT 52.5 NOT NULL;
ALTER TABLE public.crm_salary_rules ADD COLUMN IF NOT EXISTS volunteer_max_stipend numeric(12,2) DEFAULT 10000 NOT NULL;
ALTER TABLE public.crm_salary_rules ADD COLUMN IF NOT EXISTS volunteer_target_multiple numeric(8,2) DEFAULT 10 NOT NULL;
ALTER TABLE public.crm_salary_rules ADD COLUMN IF NOT EXISTS gates jsonb DEFAULT '{"SM": {"team": 75, "individual": 50}, "ASM": {"team": 65.5, "individual": 45}, "BDE": {"team": null, "individual": 20}, "BDM": {"team": 52.5, "individual": 30}, "SSM": {"team": 85, "individual": 60}, "JBDE": {"team": null, "individual": 20}}'::jsonb NOT NULL;
ALTER TABLE public.crm_salary_rules ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.crm_salary_rules ADD COLUMN IF NOT EXISTS updated_by uuid;
CREATE TABLE IF NOT EXISTS public.crm_support_handoffs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  lead_id uuid NOT NULL,
  ticket_id uuid,
  ticket_code text DEFAULT ''::text NOT NULL,
  forwarded_by uuid NOT NULL,
  note text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.crm_support_handoffs TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_support_handoffs TO authenticated;
ALTER TABLE public.crm_support_handoffs ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.crm_support_handoffs ADD COLUMN IF NOT EXISTS lead_id uuid;
ALTER TABLE public.crm_support_handoffs ADD COLUMN IF NOT EXISTS ticket_id uuid;
ALTER TABLE public.crm_support_handoffs ADD COLUMN IF NOT EXISTS ticket_code text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_support_handoffs ADD COLUMN IF NOT EXISTS forwarded_by uuid;
ALTER TABLE public.crm_support_handoffs ADD COLUMN IF NOT EXISTS note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_support_handoffs ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.crm_target_transfers (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  month date NOT NULL,
  from_user uuid NOT NULL,
  to_user uuid NOT NULL,
  amount numeric NOT NULL,
  note text DEFAULT ''::text NOT NULL,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  cancelled_at timestamp with time zone
);
GRANT ALL ON public.crm_target_transfers TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_target_transfers TO authenticated;
ALTER TABLE public.crm_target_transfers ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.crm_target_transfers ADD COLUMN IF NOT EXISTS month date;
ALTER TABLE public.crm_target_transfers ADD COLUMN IF NOT EXISTS from_user uuid;
ALTER TABLE public.crm_target_transfers ADD COLUMN IF NOT EXISTS to_user uuid;
ALTER TABLE public.crm_target_transfers ADD COLUMN IF NOT EXISTS amount numeric;
ALTER TABLE public.crm_target_transfers ADD COLUMN IF NOT EXISTS note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_target_transfers ADD COLUMN IF NOT EXISTS created_by uuid DEFAULT auth.uid();
ALTER TABLE public.crm_target_transfers ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.crm_target_transfers ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.crm_target_transfers ADD COLUMN IF NOT EXISTS cancelled_at timestamp with time zone;
CREATE TABLE IF NOT EXISTS public.crm_targets (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  owner_id uuid NOT NULL,
  month date NOT NULL,
  revenue_target numeric DEFAULT 0 NOT NULL,
  wins_target integer DEFAULT 0 NOT NULL,
  calls_target integer DEFAULT 0 NOT NULL
);
GRANT ALL ON public.crm_targets TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_targets TO authenticated;
ALTER TABLE public.crm_targets ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.crm_targets ADD COLUMN IF NOT EXISTS owner_id uuid;
ALTER TABLE public.crm_targets ADD COLUMN IF NOT EXISTS month date;
ALTER TABLE public.crm_targets ADD COLUMN IF NOT EXISTS revenue_target numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.crm_targets ADD COLUMN IF NOT EXISTS wins_target integer DEFAULT 0 NOT NULL;
ALTER TABLE public.crm_targets ADD COLUMN IF NOT EXISTS calls_target integer DEFAULT 0 NOT NULL;
CREATE TABLE IF NOT EXISTS public.crm_tasks (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  title text NOT NULL,
  owner_id uuid NOT NULL,
  customer_id uuid,
  due_date date NOT NULL,
  status text DEFAULT 'open'::text NOT NULL,
  priority text DEFAULT 'normal'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  assigned_by uuid,
  description text DEFAULT ''::text NOT NULL,
  completed_at timestamp with time zone
);
GRANT ALL ON public.crm_tasks TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_tasks TO authenticated;
ALTER TABLE public.crm_tasks ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.crm_tasks ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.crm_tasks ADD COLUMN IF NOT EXISTS owner_id uuid;
ALTER TABLE public.crm_tasks ADD COLUMN IF NOT EXISTS customer_id uuid;
ALTER TABLE public.crm_tasks ADD COLUMN IF NOT EXISTS due_date date;
ALTER TABLE public.crm_tasks ADD COLUMN IF NOT EXISTS status text DEFAULT 'open'::text NOT NULL;
ALTER TABLE public.crm_tasks ADD COLUMN IF NOT EXISTS priority text DEFAULT 'normal'::text NOT NULL;
ALTER TABLE public.crm_tasks ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.crm_tasks ADD COLUMN IF NOT EXISTS assigned_by uuid;
ALTER TABLE public.crm_tasks ADD COLUMN IF NOT EXISTS description text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_tasks ADD COLUMN IF NOT EXISTS completed_at timestamp with time zone;
CREATE TABLE IF NOT EXISTS public.crm_tickets (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  ticket_code text NOT NULL,
  customer_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  subject text NOT NULL,
  description text DEFAULT ''::text NOT NULL,
  status text DEFAULT 'open'::text NOT NULL,
  priority text DEFAULT 'normal'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.crm_tickets TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_tickets TO authenticated;
ALTER TABLE public.crm_tickets ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.crm_tickets ADD COLUMN IF NOT EXISTS ticket_code text;
ALTER TABLE public.crm_tickets ADD COLUMN IF NOT EXISTS customer_id uuid;
ALTER TABLE public.crm_tickets ADD COLUMN IF NOT EXISTS owner_id uuid;
ALTER TABLE public.crm_tickets ADD COLUMN IF NOT EXISTS subject text;
ALTER TABLE public.crm_tickets ADD COLUMN IF NOT EXISTS description text DEFAULT ''::text NOT NULL;
ALTER TABLE public.crm_tickets ADD COLUMN IF NOT EXISTS status text DEFAULT 'open'::text NOT NULL;
ALTER TABLE public.crm_tickets ADD COLUMN IF NOT EXISTS priority text DEFAULT 'normal'::text NOT NULL;
ALTER TABLE public.crm_tickets ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.crm_tickets ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.customer_form_entries (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  form_key text NOT NULL,
  customer_hash text NOT NULL,
  mobile_hash text NOT NULL,
  name_normalized text NOT NULL,
  aadhaar_hash text,
  safe_profile jsonb DEFAULT '{}'::jsonb NOT NULL,
  status text DEFAULT 'reserved'::text NOT NULL,
  source_id text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  completed_at timestamp with time zone
);
GRANT ALL ON public.customer_form_entries TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_form_entries TO authenticated;
ALTER TABLE public.customer_form_entries ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.customer_form_entries ADD COLUMN IF NOT EXISTS form_key text;
ALTER TABLE public.customer_form_entries ADD COLUMN IF NOT EXISTS customer_hash text;
ALTER TABLE public.customer_form_entries ADD COLUMN IF NOT EXISTS mobile_hash text;
ALTER TABLE public.customer_form_entries ADD COLUMN IF NOT EXISTS name_normalized text;
ALTER TABLE public.customer_form_entries ADD COLUMN IF NOT EXISTS aadhaar_hash text;
ALTER TABLE public.customer_form_entries ADD COLUMN IF NOT EXISTS safe_profile jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.customer_form_entries ADD COLUMN IF NOT EXISTS status text DEFAULT 'reserved'::text NOT NULL;
ALTER TABLE public.customer_form_entries ADD COLUMN IF NOT EXISTS source_id text;
ALTER TABLE public.customer_form_entries ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.customer_form_entries ADD COLUMN IF NOT EXISTS completed_at timestamp with time zone;
CREATE TABLE IF NOT EXISTS public.customer_reports (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  report_number text NOT NULL,
  publish_date date NOT NULL,
  title text NOT NULL,
  category text DEFAULT 'business'::text NOT NULL,
  file_path text NOT NULL,
  file_name text NOT NULL,
  file_size integer DEFAULT 0 NOT NULL,
  active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.customer_reports TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_reports TO authenticated;
ALTER TABLE public.customer_reports ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.customer_reports ADD COLUMN IF NOT EXISTS report_number text;
ALTER TABLE public.customer_reports ADD COLUMN IF NOT EXISTS publish_date date;
ALTER TABLE public.customer_reports ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.customer_reports ADD COLUMN IF NOT EXISTS category text DEFAULT 'business'::text NOT NULL;
ALTER TABLE public.customer_reports ADD COLUMN IF NOT EXISTS file_path text;
ALTER TABLE public.customer_reports ADD COLUMN IF NOT EXISTS file_name text;
ALTER TABLE public.customer_reports ADD COLUMN IF NOT EXISTS file_size integer DEFAULT 0 NOT NULL;
ALTER TABLE public.customer_reports ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.customer_reports ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.customer_ticket_events (
  action text NOT NULL,
  actor_id uuid,
  actor_name text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  note text DEFAULT ''::text NOT NULL,
  ticket_id uuid NOT NULL
);
GRANT ALL ON public.customer_ticket_events TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_ticket_events TO authenticated;
ALTER TABLE public.customer_ticket_events ADD COLUMN IF NOT EXISTS action text;
ALTER TABLE public.customer_ticket_events ADD COLUMN IF NOT EXISTS actor_id uuid;
ALTER TABLE public.customer_ticket_events ADD COLUMN IF NOT EXISTS actor_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.customer_ticket_events ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.customer_ticket_events ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.customer_ticket_events ADD COLUMN IF NOT EXISTS note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.customer_ticket_events ADD COLUMN IF NOT EXISTS ticket_id uuid;
CREATE TABLE IF NOT EXISTS public.customer_tickets (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  ticket_code text NOT NULL,
  full_name text NOT NULL,
  email text NOT NULL,
  phone text DEFAULT ''::text NOT NULL,
  customer_reference text,
  category text NOT NULL,
  priority text DEFAULT 'normal'::text NOT NULL,
  subject text NOT NULL,
  description text NOT NULL,
  status text DEFAULT 'open'::text NOT NULL,
  assigned_to uuid,
  resolution text DEFAULT ''::text NOT NULL,
  private_notes text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  channel text DEFAULT 'website'::text NOT NULL,
  csat_at timestamp with time zone,
  csat_comment text,
  csat_rating integer,
  due_at timestamp with time zone,
  escalated_at timestamp with time zone,
  escalation_level integer DEFAULT 0 NOT NULL,
  finance_request_id uuid,
  finance_status text DEFAULT 'none'::text NOT NULL,
  first_response_at timestamp with time zone,
  refund_amount numeric,
  request_type text DEFAULT 'general'::text NOT NULL,
  resolved_at timestamp with time zone,
  enquiry_lead_id uuid,
  routed_department text DEFAULT 'support'::text NOT NULL,
  forwarded_to uuid,
  final_requirement text DEFAULT ''::text NOT NULL,
  forwarded_at timestamp with time zone
);
GRANT ALL ON public.customer_tickets TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_tickets TO authenticated;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS ticket_code text;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS full_name text;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS phone text DEFAULT ''::text NOT NULL;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS customer_reference text;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS category text;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS priority text DEFAULT 'normal'::text NOT NULL;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS subject text;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS description text;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS status text DEFAULT 'open'::text NOT NULL;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS assigned_to uuid;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS resolution text DEFAULT ''::text NOT NULL;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS private_notes text DEFAULT ''::text NOT NULL;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS channel text DEFAULT 'website'::text NOT NULL;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS csat_at timestamp with time zone;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS csat_comment text;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS csat_rating integer;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS due_at timestamp with time zone;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS escalated_at timestamp with time zone;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS escalation_level integer DEFAULT 0 NOT NULL;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS finance_request_id uuid;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS finance_status text DEFAULT 'none'::text NOT NULL;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS first_response_at timestamp with time zone;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS refund_amount numeric;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS request_type text DEFAULT 'general'::text NOT NULL;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS resolved_at timestamp with time zone;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS enquiry_lead_id uuid;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS routed_department text DEFAULT 'support'::text NOT NULL;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS forwarded_to uuid;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS final_requirement text DEFAULT ''::text NOT NULL;
ALTER TABLE public.customer_tickets ADD COLUMN IF NOT EXISTS forwarded_at timestamp with time zone;
CREATE TABLE IF NOT EXISTS public.daily_work_reports (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  day date NOT NULL,
  edition text NOT NULL,
  summary jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  whatsapp_sent_at timestamp with time zone,
  whatsapp_error text
);
GRANT ALL ON public.daily_work_reports TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.daily_work_reports TO authenticated;
ALTER TABLE public.daily_work_reports ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.daily_work_reports ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.daily_work_reports ADD COLUMN IF NOT EXISTS day date;
ALTER TABLE public.daily_work_reports ADD COLUMN IF NOT EXISTS edition text;
ALTER TABLE public.daily_work_reports ADD COLUMN IF NOT EXISTS summary jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.daily_work_reports ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.daily_work_reports ADD COLUMN IF NOT EXISTS whatsapp_sent_at timestamp with time zone;
ALTER TABLE public.daily_work_reports ADD COLUMN IF NOT EXISTS whatsapp_error text;
CREATE TABLE IF NOT EXISTS public.dashboard_time_log (
  user_id uuid NOT NULL,
  day date NOT NULL,
  open_seconds integer DEFAULT 0 NOT NULL,
  active_seconds integer DEFAULT 0 NOT NULL,
  first_seen timestamp with time zone DEFAULT now() NOT NULL,
  last_seen timestamp with time zone DEFAULT now() NOT NULL,
  dashboards text[] DEFAULT '{}'::text[] NOT NULL,
  evening_open_seconds integer DEFAULT 0 NOT NULL,
  evening_active_seconds integer DEFAULT 0 NOT NULL
);
GRANT ALL ON public.dashboard_time_log TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.dashboard_time_log TO authenticated;
ALTER TABLE public.dashboard_time_log ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.dashboard_time_log ADD COLUMN IF NOT EXISTS day date;
ALTER TABLE public.dashboard_time_log ADD COLUMN IF NOT EXISTS open_seconds integer DEFAULT 0 NOT NULL;
ALTER TABLE public.dashboard_time_log ADD COLUMN IF NOT EXISTS active_seconds integer DEFAULT 0 NOT NULL;
ALTER TABLE public.dashboard_time_log ADD COLUMN IF NOT EXISTS first_seen timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.dashboard_time_log ADD COLUMN IF NOT EXISTS last_seen timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.dashboard_time_log ADD COLUMN IF NOT EXISTS dashboards text[] DEFAULT '{}'::text[] NOT NULL;
ALTER TABLE public.dashboard_time_log ADD COLUMN IF NOT EXISTS evening_open_seconds integer DEFAULT 0 NOT NULL;
ALTER TABLE public.dashboard_time_log ADD COLUMN IF NOT EXISTS evening_active_seconds integer DEFAULT 0 NOT NULL;
CREATE TABLE IF NOT EXISTS public.deal_room_access (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  application_id uuid NOT NULL,
  investor_name text NOT NULL,
  investor_firm text DEFAULT ''::text NOT NULL,
  investor_email text DEFAULT ''::text NOT NULL,
  token text DEFAULT (replace((gen_random_uuid())::text, '-'::text, ''::text) || replace((gen_random_uuid())::text, '-'::text, ''::text)) NOT NULL,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  expires_at timestamp with time zone DEFAULT (now() + '30 days'::interval) NOT NULL,
  revoked_at timestamp with time zone,
  nda_signed_at timestamp with time zone,
  nda_signed_name text DEFAULT ''::text NOT NULL,
  nda_ip text,
  nda_version text DEFAULT ''::text NOT NULL,
  view_count integer DEFAULT 0 NOT NULL,
  last_viewed_at timestamp with time zone
);
GRANT ALL ON public.deal_room_access TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.deal_room_access TO authenticated;
ALTER TABLE public.deal_room_access ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.deal_room_access ADD COLUMN IF NOT EXISTS application_id uuid;
ALTER TABLE public.deal_room_access ADD COLUMN IF NOT EXISTS investor_name text;
ALTER TABLE public.deal_room_access ADD COLUMN IF NOT EXISTS investor_firm text DEFAULT ''::text NOT NULL;
ALTER TABLE public.deal_room_access ADD COLUMN IF NOT EXISTS investor_email text DEFAULT ''::text NOT NULL;
ALTER TABLE public.deal_room_access ADD COLUMN IF NOT EXISTS token text DEFAULT (replace((gen_random_uuid())::text, '-'::text, ''::text) || replace((gen_random_uuid())::text, '-'::text, ''::text)) NOT NULL;
ALTER TABLE public.deal_room_access ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.deal_room_access ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.deal_room_access ADD COLUMN IF NOT EXISTS expires_at timestamp with time zone DEFAULT (now() + '30 days'::interval) NOT NULL;
ALTER TABLE public.deal_room_access ADD COLUMN IF NOT EXISTS revoked_at timestamp with time zone;
ALTER TABLE public.deal_room_access ADD COLUMN IF NOT EXISTS nda_signed_at timestamp with time zone;
ALTER TABLE public.deal_room_access ADD COLUMN IF NOT EXISTS nda_signed_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.deal_room_access ADD COLUMN IF NOT EXISTS nda_ip text;
ALTER TABLE public.deal_room_access ADD COLUMN IF NOT EXISTS nda_version text DEFAULT ''::text NOT NULL;
ALTER TABLE public.deal_room_access ADD COLUMN IF NOT EXISTS view_count integer DEFAULT 0 NOT NULL;
ALTER TABLE public.deal_room_access ADD COLUMN IF NOT EXISTS last_viewed_at timestamp with time zone;
CREATE TABLE IF NOT EXISTS public.deal_room_events (
  id bigint NOT NULL,
  access_id uuid NOT NULL,
  action text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.deal_room_events TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.deal_room_events TO authenticated;
ALTER TABLE public.deal_room_events ADD COLUMN IF NOT EXISTS id bigint;
ALTER TABLE public.deal_room_events ADD COLUMN IF NOT EXISTS access_id uuid;
ALTER TABLE public.deal_room_events ADD COLUMN IF NOT EXISTS action text;
ALTER TABLE public.deal_room_events ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.department_staff (
  user_id uuid NOT NULL,
  department text NOT NULL,
  level text DEFAULT 'executive'::text NOT NULL,
  approval_limit numeric,
  active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  senior boolean DEFAULT false NOT NULL
);
GRANT ALL ON public.department_staff TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.department_staff TO authenticated;
ALTER TABLE public.department_staff ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.department_staff ADD COLUMN IF NOT EXISTS department text;
ALTER TABLE public.department_staff ADD COLUMN IF NOT EXISTS level text DEFAULT 'executive'::text NOT NULL;
ALTER TABLE public.department_staff ADD COLUMN IF NOT EXISTS approval_limit numeric;
ALTER TABLE public.department_staff ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.department_staff ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.department_staff ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.department_staff ADD COLUMN IF NOT EXISTS senior boolean DEFAULT false NOT NULL;
CREATE TABLE IF NOT EXISTS public.education_district_codes (
  state_code text NOT NULL,
  district_key text NOT NULL,
  district_name text NOT NULL,
  code integer NOT NULL
);
GRANT ALL ON public.education_district_codes TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.education_district_codes TO authenticated;
ALTER TABLE public.education_district_codes ADD COLUMN IF NOT EXISTS state_code text;
ALTER TABLE public.education_district_codes ADD COLUMN IF NOT EXISTS district_key text;
ALTER TABLE public.education_district_codes ADD COLUMN IF NOT EXISTS district_name text;
ALTER TABLE public.education_district_codes ADD COLUMN IF NOT EXISTS code integer;
CREATE TABLE IF NOT EXISTS public.education_staff_access (
  user_id uuid NOT NULL,
  designation text NOT NULL,
  manager_id uuid,
  referral_code text NOT NULL,
  active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.education_staff_access TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.education_staff_access TO authenticated;
ALTER TABLE public.education_staff_access ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.education_staff_access ADD COLUMN IF NOT EXISTS designation text;
ALTER TABLE public.education_staff_access ADD COLUMN IF NOT EXISTS manager_id uuid;
ALTER TABLE public.education_staff_access ADD COLUMN IF NOT EXISTS referral_code text;
ALTER TABLE public.education_staff_access ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.education_staff_access ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.education_support_registrations (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  ack_number text DEFAULT ''::text NOT NULL,
  student_category text NOT NULL,
  current_class text,
  course_name text,
  education_sector text,
  institution_name text NOT NULL,
  education jsonb DEFAULT '{}'::jsonb NOT NULL,
  student_name text NOT NULL,
  father_name text NOT NULL,
  mother_name text NOT NULL,
  date_of_birth date NOT NULL,
  gender text NOT NULL,
  nationality text NOT NULL,
  mobile text NOT NULL,
  whatsapp text,
  email text NOT NULL,
  permanent_address text NOT NULL,
  current_address text NOT NULL,
  state text NOT NULL,
  district text NOT NULL,
  city text NOT NULL,
  pin_code text NOT NULL,
  is_minor boolean DEFAULT false NOT NULL,
  guardian_name text,
  guardian_mobile text,
  guardian_email text,
  guardian_relationship text,
  guardian_consent_at timestamp with time zone,
  without_coordinator boolean DEFAULT false NOT NULL,
  coordinator jsonb DEFAULT '{}'::jsonb NOT NULL,
  coordinator_code text,
  coordinator_id uuid,
  application_type text NOT NULL,
  registration_fee integer NOT NULL,
  payment_status text DEFAULT 'pending'::text NOT NULL,
  payment_reference text,
  payment_reference_at timestamp with time zone,
  receipt_token_hash text NOT NULL,
  status text DEFAULT 'submitted'::text NOT NULL,
  status_reason text DEFAULT ''::text NOT NULL,
  declarations jsonb DEFAULT '{}'::jsonb NOT NULL,
  form_status text DEFAULT 'started'::text NOT NULL,
  completed_at timestamp with time zone,
  approval_status text DEFAULT 'pending'::text NOT NULL,
  approved_at timestamp with time zone,
  approved_by uuid,
  private_details_ciphertext text,
  aadhaar_last_four text,
  review_flags jsonb DEFAULT '[]'::jsonb NOT NULL,
  ai_review text DEFAULT ''::text NOT NULL,
  flags_checked_at timestamp with time zone,
  flags_confirmed_at timestamp with time zone,
  flags_confirmed_by uuid,
  flags_confirm_note text DEFAULT ''::text NOT NULL,
  employee_verified_at timestamp with time zone,
  employee_verified_by uuid,
  employee_verification_note text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  registration_id text,
  form_date date,
  form_date_set_by uuid,
  form_date_set_at timestamp with time zone,
  form_date_reason text DEFAULT ''::text NOT NULL,
  payment_bank_reference text
);
GRANT ALL ON public.education_support_registrations TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.education_support_registrations TO authenticated;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS ack_number text DEFAULT ''::text NOT NULL;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS student_category text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS current_class text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS course_name text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS education_sector text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS institution_name text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS education jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS student_name text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS father_name text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS mother_name text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS date_of_birth date;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS gender text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS nationality text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS mobile text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS whatsapp text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS permanent_address text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS current_address text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS state text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS district text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS city text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS pin_code text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS is_minor boolean DEFAULT false NOT NULL;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS guardian_name text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS guardian_mobile text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS guardian_email text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS guardian_relationship text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS guardian_consent_at timestamp with time zone;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS without_coordinator boolean DEFAULT false NOT NULL;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS coordinator jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS coordinator_code text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS coordinator_id uuid;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS application_type text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS registration_fee integer;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS payment_status text DEFAULT 'pending'::text NOT NULL;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS payment_reference text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS payment_reference_at timestamp with time zone;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS receipt_token_hash text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS status text DEFAULT 'submitted'::text NOT NULL;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS status_reason text DEFAULT ''::text NOT NULL;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS declarations jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS form_status text DEFAULT 'started'::text NOT NULL;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS completed_at timestamp with time zone;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS approval_status text DEFAULT 'pending'::text NOT NULL;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS approved_at timestamp with time zone;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS approved_by uuid;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS private_details_ciphertext text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS aadhaar_last_four text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS review_flags jsonb DEFAULT '[]'::jsonb NOT NULL;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS ai_review text DEFAULT ''::text NOT NULL;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS flags_checked_at timestamp with time zone;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS flags_confirmed_at timestamp with time zone;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS flags_confirmed_by uuid;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS flags_confirm_note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS employee_verified_at timestamp with time zone;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS employee_verified_by uuid;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS employee_verification_note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS registration_id text;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS form_date date;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS form_date_set_by uuid;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS form_date_set_at timestamp with time zone;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS form_date_reason text DEFAULT ''::text NOT NULL;
ALTER TABLE public.education_support_registrations ADD COLUMN IF NOT EXISTS payment_bank_reference text;
CREATE TABLE IF NOT EXISTS public.email_outbox (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  lead_id uuid NOT NULL,
  customer_id uuid,
  source text DEFAULT ''::text NOT NULL,
  email text DEFAULT ''::text NOT NULL,
  full_name text DEFAULT ''::text NOT NULL,
  reference text DEFAULT ''::text NOT NULL,
  kind text DEFAULT 'welcome'::text NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  provider text,
  provider_message_id text,
  attempts integer DEFAULT 0 NOT NULL,
  next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
  error text,
  status_times jsonb DEFAULT '{}'::jsonb NOT NULL,
  sent_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.email_outbox TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.email_outbox TO authenticated;
ALTER TABLE public.email_outbox ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.email_outbox ADD COLUMN IF NOT EXISTS lead_id uuid;
ALTER TABLE public.email_outbox ADD COLUMN IF NOT EXISTS customer_id uuid;
ALTER TABLE public.email_outbox ADD COLUMN IF NOT EXISTS source text DEFAULT ''::text NOT NULL;
ALTER TABLE public.email_outbox ADD COLUMN IF NOT EXISTS email text DEFAULT ''::text NOT NULL;
ALTER TABLE public.email_outbox ADD COLUMN IF NOT EXISTS full_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.email_outbox ADD COLUMN IF NOT EXISTS reference text DEFAULT ''::text NOT NULL;
ALTER TABLE public.email_outbox ADD COLUMN IF NOT EXISTS kind text DEFAULT 'welcome'::text NOT NULL;
ALTER TABLE public.email_outbox ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending'::text NOT NULL;
ALTER TABLE public.email_outbox ADD COLUMN IF NOT EXISTS provider text;
ALTER TABLE public.email_outbox ADD COLUMN IF NOT EXISTS provider_message_id text;
ALTER TABLE public.email_outbox ADD COLUMN IF NOT EXISTS attempts integer DEFAULT 0 NOT NULL;
ALTER TABLE public.email_outbox ADD COLUMN IF NOT EXISTS next_attempt_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.email_outbox ADD COLUMN IF NOT EXISTS error text;
ALTER TABLE public.email_outbox ADD COLUMN IF NOT EXISTS status_times jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.email_outbox ADD COLUMN IF NOT EXISTS sent_by uuid;
ALTER TABLE public.email_outbox ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.email_outbox ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.email_sent_log (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  sent_by uuid NOT NULL,
  to_email text NOT NULL,
  subject text DEFAULT ''::text NOT NULL,
  template text DEFAULT ''::text NOT NULL,
  status text DEFAULT 'sent'::text NOT NULL,
  provider_message_id text,
  error text,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.email_sent_log TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.email_sent_log TO authenticated;
ALTER TABLE public.email_sent_log ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.email_sent_log ADD COLUMN IF NOT EXISTS sent_by uuid;
ALTER TABLE public.email_sent_log ADD COLUMN IF NOT EXISTS to_email text;
ALTER TABLE public.email_sent_log ADD COLUMN IF NOT EXISTS subject text DEFAULT ''::text NOT NULL;
ALTER TABLE public.email_sent_log ADD COLUMN IF NOT EXISTS template text DEFAULT ''::text NOT NULL;
ALTER TABLE public.email_sent_log ADD COLUMN IF NOT EXISTS status text DEFAULT 'sent'::text NOT NULL;
ALTER TABLE public.email_sent_log ADD COLUMN IF NOT EXISTS provider_message_id text;
ALTER TABLE public.email_sent_log ADD COLUMN IF NOT EXISTS error text;
ALTER TABLE public.email_sent_log ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.employee_verification_attempts (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  employee_id text NOT NULL,
  success boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.employee_verification_attempts TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.employee_verification_attempts TO authenticated;
ALTER TABLE public.employee_verification_attempts ADD COLUMN IF NOT EXISTS id bigint GENERATED ALWAYS AS IDENTITY;
ALTER TABLE public.employee_verification_attempts ADD COLUMN IF NOT EXISTS employee_id text;
ALTER TABLE public.employee_verification_attempts ADD COLUMN IF NOT EXISTS success boolean DEFAULT false NOT NULL;
ALTER TABLE public.employee_verification_attempts ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.employees (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  employee_id text NOT NULL,
  code_hash text NOT NULL,
  full_name text NOT NULL,
  photo_url text,
  designation text NOT NULL,
  department text NOT NULL,
  status text DEFAULT 'active'::text NOT NULL,
  valid_until date,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  card_issued_at timestamp with time zone,
  card_reprints integer DEFAULT 0 NOT NULL,
  card_status text DEFAULT 'active'::text NOT NULL,
  joining_date date,
  public_listing boolean DEFAULT false NOT NULL
);
GRANT ALL ON public.employees TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.employees TO authenticated;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS employee_id text;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS code_hash text;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS full_name text;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS photo_url text;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS designation text;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS department text;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS status text DEFAULT 'active'::text NOT NULL;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS valid_until date;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS card_issued_at timestamp with time zone;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS card_reprints integer DEFAULT 0 NOT NULL;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS card_status text DEFAULT 'active'::text NOT NULL;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS joining_date date;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS public_listing boolean DEFAULT false NOT NULL;
CREATE TABLE IF NOT EXISTS public.fin_accounts (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  name text NOT NULL,
  kind text DEFAULT 'bank'::text NOT NULL,
  bank_name text DEFAULT ''::text NOT NULL,
  account_last4 text DEFAULT ''::text NOT NULL,
  opening_balance numeric(18,2) DEFAULT 0 NOT NULL,
  opening_date date DEFAULT CURRENT_DATE NOT NULL,
  low_balance_alert numeric(18,2) DEFAULT 0 NOT NULL,
  active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  created_by uuid DEFAULT auth.uid()
);
GRANT ALL ON public.fin_accounts TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fin_accounts TO authenticated;
ALTER TABLE public.fin_accounts ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.fin_accounts ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.fin_accounts ADD COLUMN IF NOT EXISTS kind text DEFAULT 'bank'::text NOT NULL;
ALTER TABLE public.fin_accounts ADD COLUMN IF NOT EXISTS bank_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.fin_accounts ADD COLUMN IF NOT EXISTS account_last4 text DEFAULT ''::text NOT NULL;
ALTER TABLE public.fin_accounts ADD COLUMN IF NOT EXISTS opening_balance numeric(18,2) DEFAULT 0 NOT NULL;
ALTER TABLE public.fin_accounts ADD COLUMN IF NOT EXISTS opening_date date DEFAULT CURRENT_DATE NOT NULL;
ALTER TABLE public.fin_accounts ADD COLUMN IF NOT EXISTS low_balance_alert numeric(18,2) DEFAULT 0 NOT NULL;
ALTER TABLE public.fin_accounts ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.fin_accounts ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.fin_accounts ADD COLUMN IF NOT EXISTS created_by uuid DEFAULT auth.uid();
CREATE TABLE IF NOT EXISTS public.fin_bank_lines (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  account_id uuid NOT NULL,
  line_date date NOT NULL,
  description text DEFAULT ''::text NOT NULL,
  ref text DEFAULT ''::text NOT NULL,
  amount numeric(18,2) NOT NULL,
  status text DEFAULT 'unmatched'::text NOT NULL,
  transaction_id uuid,
  note text DEFAULT ''::text NOT NULL,
  imported_by uuid DEFAULT auth.uid(),
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  reconciled_at timestamp with time zone,
  reconciled_by uuid
);
GRANT ALL ON public.fin_bank_lines TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fin_bank_lines TO authenticated;
ALTER TABLE public.fin_bank_lines ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.fin_bank_lines ADD COLUMN IF NOT EXISTS account_id uuid;
ALTER TABLE public.fin_bank_lines ADD COLUMN IF NOT EXISTS line_date date;
ALTER TABLE public.fin_bank_lines ADD COLUMN IF NOT EXISTS description text DEFAULT ''::text NOT NULL;
ALTER TABLE public.fin_bank_lines ADD COLUMN IF NOT EXISTS ref text DEFAULT ''::text NOT NULL;
ALTER TABLE public.fin_bank_lines ADD COLUMN IF NOT EXISTS amount numeric(18,2);
ALTER TABLE public.fin_bank_lines ADD COLUMN IF NOT EXISTS status text DEFAULT 'unmatched'::text NOT NULL;
ALTER TABLE public.fin_bank_lines ADD COLUMN IF NOT EXISTS transaction_id uuid;
ALTER TABLE public.fin_bank_lines ADD COLUMN IF NOT EXISTS note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.fin_bank_lines ADD COLUMN IF NOT EXISTS imported_by uuid DEFAULT auth.uid();
ALTER TABLE public.fin_bank_lines ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.fin_bank_lines ADD COLUMN IF NOT EXISTS reconciled_at timestamp with time zone;
ALTER TABLE public.fin_bank_lines ADD COLUMN IF NOT EXISTS reconciled_by uuid;
CREATE TABLE IF NOT EXISTS public.fin_budgets (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  month date NOT NULL,
  department text DEFAULT 'All'::text NOT NULL,
  category text NOT NULL,
  amount numeric(18,2) NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  created_by uuid DEFAULT auth.uid()
);
GRANT ALL ON public.fin_budgets TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fin_budgets TO authenticated;
ALTER TABLE public.fin_budgets ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.fin_budgets ADD COLUMN IF NOT EXISTS month date;
ALTER TABLE public.fin_budgets ADD COLUMN IF NOT EXISTS department text DEFAULT 'All'::text NOT NULL;
ALTER TABLE public.fin_budgets ADD COLUMN IF NOT EXISTS category text;
ALTER TABLE public.fin_budgets ADD COLUMN IF NOT EXISTS amount numeric(18,2);
ALTER TABLE public.fin_budgets ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.fin_budgets ADD COLUMN IF NOT EXISTS created_by uuid DEFAULT auth.uid();
CREATE TABLE IF NOT EXISTS public.fin_dues (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  direction text NOT NULL,
  party_id uuid,
  party_name text DEFAULT ''::text NOT NULL,
  invoice_ref text DEFAULT ''::text NOT NULL,
  amount numeric(18,2) NOT NULL,
  due_date date NOT NULL,
  description text DEFAULT ''::text NOT NULL,
  next_follow_up date,
  hold_status text DEFAULT 'none'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  created_by uuid DEFAULT auth.uid()
);
GRANT ALL ON public.fin_dues TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fin_dues TO authenticated;
ALTER TABLE public.fin_dues ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.fin_dues ADD COLUMN IF NOT EXISTS direction text;
ALTER TABLE public.fin_dues ADD COLUMN IF NOT EXISTS party_id uuid;
ALTER TABLE public.fin_dues ADD COLUMN IF NOT EXISTS party_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.fin_dues ADD COLUMN IF NOT EXISTS invoice_ref text DEFAULT ''::text NOT NULL;
ALTER TABLE public.fin_dues ADD COLUMN IF NOT EXISTS amount numeric(18,2);
ALTER TABLE public.fin_dues ADD COLUMN IF NOT EXISTS due_date date;
ALTER TABLE public.fin_dues ADD COLUMN IF NOT EXISTS description text DEFAULT ''::text NOT NULL;
ALTER TABLE public.fin_dues ADD COLUMN IF NOT EXISTS next_follow_up date;
ALTER TABLE public.fin_dues ADD COLUMN IF NOT EXISTS hold_status text DEFAULT 'none'::text NOT NULL;
ALTER TABLE public.fin_dues ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.fin_dues ADD COLUMN IF NOT EXISTS created_by uuid DEFAULT auth.uid();
CREATE TABLE IF NOT EXISTS public.fin_transactions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  ref text NOT NULL,
  txn_date date DEFAULT CURRENT_DATE NOT NULL,
  direction text NOT NULL,
  type text NOT NULL,
  amount numeric(18,2) NOT NULL,
  account_id uuid,
  mode text DEFAULT 'bank'::text NOT NULL,
  utr text DEFAULT ''::text NOT NULL,
  category text DEFAULT ''::text NOT NULL,
  department text DEFAULT 'All'::text NOT NULL,
  party_id uuid,
  party_name text DEFAULT ''::text NOT NULL,
  due_id uuid,
  description text DEFAULT ''::text NOT NULL,
  proof_path text DEFAULT ''::text NOT NULL,
  source text DEFAULT 'manual'::text NOT NULL,
  source_id uuid,
  corrects_id uuid,
  status text DEFAULT 'recorded'::text NOT NULL,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  verified_by uuid,
  verified_at timestamp with time zone,
  reconciled_by uuid,
  reconciled_at timestamp with time zone,
  void_reason text DEFAULT ''::text NOT NULL,
  voided_by uuid,
  voided_at timestamp with time zone
);
GRANT ALL ON public.fin_transactions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fin_transactions TO authenticated;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS ref text;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS txn_date date DEFAULT CURRENT_DATE NOT NULL;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS direction text;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS type text;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS amount numeric(18,2);
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS account_id uuid;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS mode text DEFAULT 'bank'::text NOT NULL;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS utr text DEFAULT ''::text NOT NULL;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS category text DEFAULT ''::text NOT NULL;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS department text DEFAULT 'All'::text NOT NULL;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS party_id uuid;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS party_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS due_id uuid;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS description text DEFAULT ''::text NOT NULL;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS proof_path text DEFAULT ''::text NOT NULL;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS source text DEFAULT 'manual'::text NOT NULL;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS source_id uuid;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS corrects_id uuid;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS status text DEFAULT 'recorded'::text NOT NULL;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS created_by uuid DEFAULT auth.uid();
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS verified_by uuid;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS verified_at timestamp with time zone;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS reconciled_by uuid;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS reconciled_at timestamp with time zone;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS void_reason text DEFAULT ''::text NOT NULL;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS voided_by uuid;
ALTER TABLE public.fin_transactions ADD COLUMN IF NOT EXISTS voided_at timestamp with time zone;
CREATE TABLE IF NOT EXISTS public.fin_vendors (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  name text NOT NULL,
  kind text DEFAULT 'vendor'::text NOT NULL,
  contact_name text DEFAULT ''::text NOT NULL,
  phone text DEFAULT ''::text NOT NULL,
  email text DEFAULT ''::text NOT NULL,
  gstin text DEFAULT ''::text NOT NULL,
  bank_last4 text DEFAULT ''::text NOT NULL,
  notes text DEFAULT ''::text NOT NULL,
  active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  created_by uuid DEFAULT auth.uid()
);
GRANT ALL ON public.fin_vendors TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fin_vendors TO authenticated;
ALTER TABLE public.fin_vendors ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.fin_vendors ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.fin_vendors ADD COLUMN IF NOT EXISTS kind text DEFAULT 'vendor'::text NOT NULL;
ALTER TABLE public.fin_vendors ADD COLUMN IF NOT EXISTS contact_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.fin_vendors ADD COLUMN IF NOT EXISTS phone text DEFAULT ''::text NOT NULL;
ALTER TABLE public.fin_vendors ADD COLUMN IF NOT EXISTS email text DEFAULT ''::text NOT NULL;
ALTER TABLE public.fin_vendors ADD COLUMN IF NOT EXISTS gstin text DEFAULT ''::text NOT NULL;
ALTER TABLE public.fin_vendors ADD COLUMN IF NOT EXISTS bank_last4 text DEFAULT ''::text NOT NULL;
ALTER TABLE public.fin_vendors ADD COLUMN IF NOT EXISTS notes text DEFAULT ''::text NOT NULL;
ALTER TABLE public.fin_vendors ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.fin_vendors ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.fin_vendors ADD COLUMN IF NOT EXISTS created_by uuid DEFAULT auth.uid();
CREATE TABLE IF NOT EXISTS public.form_submission_limits (
  key_hash text NOT NULL,
  window_started_at timestamp with time zone DEFAULT now() NOT NULL,
  attempts integer DEFAULT 0 NOT NULL
);
GRANT ALL ON public.form_submission_limits TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.form_submission_limits TO authenticated;
ALTER TABLE public.form_submission_limits ADD COLUMN IF NOT EXISTS key_hash text;
ALTER TABLE public.form_submission_limits ADD COLUMN IF NOT EXISTS window_started_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.form_submission_limits ADD COLUMN IF NOT EXISTS attempts integer DEFAULT 0 NOT NULL;
CREATE TABLE IF NOT EXISTS public.foundation_submissions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  kind text NOT NULL,
  full_name text NOT NULL,
  email text NOT NULL,
  phone text NOT NULL,
  details jsonb DEFAULT '{}'::jsonb NOT NULL,
  status text DEFAULT 'new'::text NOT NULL,
  admin_notes text DEFAULT ''::text NOT NULL,
  coordinator_code text,
  coordinator_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  ack_number text DEFAULT ''::text NOT NULL
);
GRANT ALL ON public.foundation_submissions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.foundation_submissions TO authenticated;
ALTER TABLE public.foundation_submissions ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.foundation_submissions ADD COLUMN IF NOT EXISTS kind text;
ALTER TABLE public.foundation_submissions ADD COLUMN IF NOT EXISTS full_name text;
ALTER TABLE public.foundation_submissions ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.foundation_submissions ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE public.foundation_submissions ADD COLUMN IF NOT EXISTS details jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.foundation_submissions ADD COLUMN IF NOT EXISTS status text DEFAULT 'new'::text NOT NULL;
ALTER TABLE public.foundation_submissions ADD COLUMN IF NOT EXISTS admin_notes text DEFAULT ''::text NOT NULL;
ALTER TABLE public.foundation_submissions ADD COLUMN IF NOT EXISTS coordinator_code text;
ALTER TABLE public.foundation_submissions ADD COLUMN IF NOT EXISTS coordinator_id uuid;
ALTER TABLE public.foundation_submissions ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.foundation_submissions ADD COLUMN IF NOT EXISTS ack_number text DEFAULT ''::text NOT NULL;
CREATE TABLE IF NOT EXISTS public.funding_applications (
  category text DEFAULT 'idea'::text NOT NULL,
  client_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  created_by uuid,
  funding_ask numeric,
  funding_type text DEFAULT ''::text NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  internal_notes text DEFAULT ''::text NOT NULL,
  next_action text DEFAULT ''::text NOT NULL,
  stage_id uuid,
  status text DEFAULT 'active'::text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  use_of_funds text DEFAULT ''::text NOT NULL
);
GRANT ALL ON public.funding_applications TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.funding_applications TO authenticated;
ALTER TABLE public.funding_applications ADD COLUMN IF NOT EXISTS category text DEFAULT 'idea'::text NOT NULL;
ALTER TABLE public.funding_applications ADD COLUMN IF NOT EXISTS client_id uuid;
ALTER TABLE public.funding_applications ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.funding_applications ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.funding_applications ADD COLUMN IF NOT EXISTS funding_ask numeric;
ALTER TABLE public.funding_applications ADD COLUMN IF NOT EXISTS funding_type text DEFAULT ''::text NOT NULL;
ALTER TABLE public.funding_applications ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.funding_applications ADD COLUMN IF NOT EXISTS internal_notes text DEFAULT ''::text NOT NULL;
ALTER TABLE public.funding_applications ADD COLUMN IF NOT EXISTS next_action text DEFAULT ''::text NOT NULL;
ALTER TABLE public.funding_applications ADD COLUMN IF NOT EXISTS stage_id uuid;
ALTER TABLE public.funding_applications ADD COLUMN IF NOT EXISTS status text DEFAULT 'active'::text NOT NULL;
ALTER TABLE public.funding_applications ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.funding_applications ADD COLUMN IF NOT EXISTS use_of_funds text DEFAULT ''::text NOT NULL;
CREATE TABLE IF NOT EXISTS public.funding_stage_history (
  application_id uuid NOT NULL,
  changed_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  from_stage uuid,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  note text DEFAULT ''::text NOT NULL,
  status text,
  to_stage uuid
);
GRANT ALL ON public.funding_stage_history TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.funding_stage_history TO authenticated;
ALTER TABLE public.funding_stage_history ADD COLUMN IF NOT EXISTS application_id uuid;
ALTER TABLE public.funding_stage_history ADD COLUMN IF NOT EXISTS changed_by uuid;
ALTER TABLE public.funding_stage_history ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.funding_stage_history ADD COLUMN IF NOT EXISTS from_stage uuid;
ALTER TABLE public.funding_stage_history ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.funding_stage_history ADD COLUMN IF NOT EXISTS note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.funding_stage_history ADD COLUMN IF NOT EXISTS status text;
ALTER TABLE public.funding_stage_history ADD COLUMN IF NOT EXISTS to_stage uuid;
CREATE TABLE IF NOT EXISTS public.funding_stages (
  active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  description text DEFAULT ''::text NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  jury_round integer,
  name text NOT NULL,
  position integer NOT NULL,
  required_docs text DEFAULT ''::text NOT NULL
);
GRANT ALL ON public.funding_stages TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.funding_stages TO authenticated;
ALTER TABLE public.funding_stages ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.funding_stages ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.funding_stages ADD COLUMN IF NOT EXISTS description text DEFAULT ''::text NOT NULL;
ALTER TABLE public.funding_stages ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.funding_stages ADD COLUMN IF NOT EXISTS jury_round integer;
ALTER TABLE public.funding_stages ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.funding_stages ADD COLUMN IF NOT EXISTS position integer;
ALTER TABLE public.funding_stages ADD COLUMN IF NOT EXISTS required_docs text DEFAULT ''::text NOT NULL;
CREATE TABLE IF NOT EXISTS public.global_settings (
  key text NOT NULL,
  value jsonb DEFAULT 'null'::jsonb NOT NULL,
  category text DEFAULT 'General'::text NOT NULL,
  label text DEFAULT ''::text NOT NULL,
  description text DEFAULT ''::text NOT NULL,
  is_public boolean DEFAULT false NOT NULL,
  updated_by uuid,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.global_settings TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.global_settings TO authenticated;
ALTER TABLE public.global_settings ADD COLUMN IF NOT EXISTS key text;
ALTER TABLE public.global_settings ADD COLUMN IF NOT EXISTS value jsonb DEFAULT 'null'::jsonb NOT NULL;
ALTER TABLE public.global_settings ADD COLUMN IF NOT EXISTS category text DEFAULT 'General'::text NOT NULL;
ALTER TABLE public.global_settings ADD COLUMN IF NOT EXISTS label text DEFAULT ''::text NOT NULL;
ALTER TABLE public.global_settings ADD COLUMN IF NOT EXISTS description text DEFAULT ''::text NOT NULL;
ALTER TABLE public.global_settings ADD COLUMN IF NOT EXISTS is_public boolean DEFAULT false NOT NULL;
ALTER TABLE public.global_settings ADD COLUMN IF NOT EXISTS updated_by uuid;
ALTER TABLE public.global_settings ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.google_copy_settings (
  id smallint DEFAULT 1 NOT NULL,
  sheet_id text,
  sheet_title text DEFAULT ''::text NOT NULL,
  drive_folder_id text,
  drive_folder_title text DEFAULT ''::text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_by uuid
);
GRANT ALL ON public.google_copy_settings TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.google_copy_settings TO authenticated;
ALTER TABLE public.google_copy_settings ADD COLUMN IF NOT EXISTS id smallint DEFAULT 1 NOT NULL;
ALTER TABLE public.google_copy_settings ADD COLUMN IF NOT EXISTS sheet_id text;
ALTER TABLE public.google_copy_settings ADD COLUMN IF NOT EXISTS sheet_title text DEFAULT ''::text NOT NULL;
ALTER TABLE public.google_copy_settings ADD COLUMN IF NOT EXISTS drive_folder_id text;
ALTER TABLE public.google_copy_settings ADD COLUMN IF NOT EXISTS drive_folder_title text DEFAULT ''::text NOT NULL;
ALTER TABLE public.google_copy_settings ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.google_copy_settings ADD COLUMN IF NOT EXISTS updated_by uuid;
CREATE TABLE IF NOT EXISTS public.hero_images (
  page text NOT NULL,
  theme text NOT NULL,
  image_url text NOT NULL,
  storage_path text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_by uuid
);
GRANT ALL ON public.hero_images TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hero_images TO authenticated;
ALTER TABLE public.hero_images ADD COLUMN IF NOT EXISTS page text;
ALTER TABLE public.hero_images ADD COLUMN IF NOT EXISTS theme text;
ALTER TABLE public.hero_images ADD COLUMN IF NOT EXISTS image_url text;
ALTER TABLE public.hero_images ADD COLUMN IF NOT EXISTS storage_path text;
ALTER TABLE public.hero_images ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hero_images ADD COLUMN IF NOT EXISTS updated_by uuid;
CREATE TABLE IF NOT EXISTS public.hr_advances (
  amount numeric NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  created_by uuid,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  monthly_recovery numeric NOT NULL,
  note text DEFAULT ''::text NOT NULL,
  request_id uuid,
  start_month date NOT NULL,
  status text DEFAULT 'active'::text NOT NULL,
  user_id uuid NOT NULL
);
GRANT ALL ON public.hr_advances TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_advances TO authenticated;
ALTER TABLE public.hr_advances ADD COLUMN IF NOT EXISTS amount numeric;
ALTER TABLE public.hr_advances ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_advances ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.hr_advances ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.hr_advances ADD COLUMN IF NOT EXISTS monthly_recovery numeric;
ALTER TABLE public.hr_advances ADD COLUMN IF NOT EXISTS note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_advances ADD COLUMN IF NOT EXISTS request_id uuid;
ALTER TABLE public.hr_advances ADD COLUMN IF NOT EXISTS start_month date;
ALTER TABLE public.hr_advances ADD COLUMN IF NOT EXISTS status text DEFAULT 'active'::text NOT NULL;
ALTER TABLE public.hr_advances ADD COLUMN IF NOT EXISTS user_id uuid;
CREATE TABLE IF NOT EXISTS public.hr_appraisals (
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  improvements text DEFAULT ''::text NOT NULL,
  increment_percent numeric DEFAULT 0 NOT NULL,
  kpi_score numeric,
  period text NOT NULL,
  rating numeric,
  reviewer_id uuid,
  status text DEFAULT 'draft'::text NOT NULL,
  strengths text DEFAULT ''::text NOT NULL,
  user_id uuid NOT NULL
);
GRANT ALL ON public.hr_appraisals TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_appraisals TO authenticated;
ALTER TABLE public.hr_appraisals ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_appraisals ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.hr_appraisals ADD COLUMN IF NOT EXISTS improvements text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_appraisals ADD COLUMN IF NOT EXISTS increment_percent numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_appraisals ADD COLUMN IF NOT EXISTS kpi_score numeric;
ALTER TABLE public.hr_appraisals ADD COLUMN IF NOT EXISTS period text;
ALTER TABLE public.hr_appraisals ADD COLUMN IF NOT EXISTS rating numeric;
ALTER TABLE public.hr_appraisals ADD COLUMN IF NOT EXISTS reviewer_id uuid;
ALTER TABLE public.hr_appraisals ADD COLUMN IF NOT EXISTS status text DEFAULT 'draft'::text NOT NULL;
ALTER TABLE public.hr_appraisals ADD COLUMN IF NOT EXISTS strengths text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_appraisals ADD COLUMN IF NOT EXISTS user_id uuid;
CREATE TABLE IF NOT EXISTS public.hr_assessments (
  candidate_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  created_by uuid,
  due_at timestamp with time zone,
  evaluator_notes text DEFAULT ''::text NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  instructions text DEFAULT ''::text NOT NULL,
  kind text NOT NULL,
  link text DEFAULT ''::text NOT NULL,
  marks numeric,
  max_marks integer DEFAULT 100 NOT NULL,
  result text DEFAULT ''::text NOT NULL,
  share_score boolean DEFAULT false NOT NULL,
  status text DEFAULT 'assigned'::text NOT NULL,
  submission_note text DEFAULT ''::text NOT NULL,
  submission_path text,
  submitted_at timestamp with time zone,
  title text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.hr_assessments TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_assessments TO authenticated;
ALTER TABLE public.hr_assessments ADD COLUMN IF NOT EXISTS candidate_id uuid;
ALTER TABLE public.hr_assessments ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_assessments ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.hr_assessments ADD COLUMN IF NOT EXISTS due_at timestamp with time zone;
ALTER TABLE public.hr_assessments ADD COLUMN IF NOT EXISTS evaluator_notes text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_assessments ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.hr_assessments ADD COLUMN IF NOT EXISTS instructions text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_assessments ADD COLUMN IF NOT EXISTS kind text;
ALTER TABLE public.hr_assessments ADD COLUMN IF NOT EXISTS link text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_assessments ADD COLUMN IF NOT EXISTS marks numeric;
ALTER TABLE public.hr_assessments ADD COLUMN IF NOT EXISTS max_marks integer DEFAULT 100 NOT NULL;
ALTER TABLE public.hr_assessments ADD COLUMN IF NOT EXISTS result text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_assessments ADD COLUMN IF NOT EXISTS share_score boolean DEFAULT false NOT NULL;
ALTER TABLE public.hr_assessments ADD COLUMN IF NOT EXISTS status text DEFAULT 'assigned'::text NOT NULL;
ALTER TABLE public.hr_assessments ADD COLUMN IF NOT EXISTS submission_note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_assessments ADD COLUMN IF NOT EXISTS submission_path text;
ALTER TABLE public.hr_assessments ADD COLUMN IF NOT EXISTS submitted_at timestamp with time zone;
ALTER TABLE public.hr_assessments ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.hr_assessments ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.hr_attendance_corrections (
  check_in timestamp with time zone,
  check_out timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  day date NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  reason text NOT NULL,
  requested_status text NOT NULL,
  review_note text DEFAULT ''::text NOT NULL,
  reviewed_at timestamp with time zone,
  reviewed_by uuid,
  status text DEFAULT 'pending'::text NOT NULL,
  user_id uuid DEFAULT auth.uid() NOT NULL
);
GRANT ALL ON public.hr_attendance_corrections TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_attendance_corrections TO authenticated;
ALTER TABLE public.hr_attendance_corrections ADD COLUMN IF NOT EXISTS check_in timestamp with time zone;
ALTER TABLE public.hr_attendance_corrections ADD COLUMN IF NOT EXISTS check_out timestamp with time zone;
ALTER TABLE public.hr_attendance_corrections ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_attendance_corrections ADD COLUMN IF NOT EXISTS day date;
ALTER TABLE public.hr_attendance_corrections ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.hr_attendance_corrections ADD COLUMN IF NOT EXISTS reason text;
ALTER TABLE public.hr_attendance_corrections ADD COLUMN IF NOT EXISTS requested_status text;
ALTER TABLE public.hr_attendance_corrections ADD COLUMN IF NOT EXISTS review_note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_attendance_corrections ADD COLUMN IF NOT EXISTS reviewed_at timestamp with time zone;
ALTER TABLE public.hr_attendance_corrections ADD COLUMN IF NOT EXISTS reviewed_by uuid;
ALTER TABLE public.hr_attendance_corrections ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending'::text NOT NULL;
ALTER TABLE public.hr_attendance_corrections ADD COLUMN IF NOT EXISTS user_id uuid DEFAULT auth.uid() NOT NULL;
CREATE TABLE IF NOT EXISTS public.hr_candidate_events (
  actor_id uuid,
  actor_name text DEFAULT ''::text NOT NULL,
  candidate_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  from_stage text,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  to_stage text NOT NULL
);
GRANT ALL ON public.hr_candidate_events TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_candidate_events TO authenticated;
ALTER TABLE public.hr_candidate_events ADD COLUMN IF NOT EXISTS actor_id uuid;
ALTER TABLE public.hr_candidate_events ADD COLUMN IF NOT EXISTS actor_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidate_events ADD COLUMN IF NOT EXISTS candidate_id uuid;
ALTER TABLE public.hr_candidate_events ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_candidate_events ADD COLUMN IF NOT EXISTS from_stage text;
ALTER TABLE public.hr_candidate_events ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.hr_candidate_events ADD COLUMN IF NOT EXISTS to_stage text;
CREATE TABLE IF NOT EXISTS public.hr_candidate_messages (
  body text NOT NULL,
  candidate_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  file_path text,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  kind text DEFAULT 'message'::text NOT NULL,
  sender text NOT NULL,
  sender_id uuid
);
GRANT ALL ON public.hr_candidate_messages TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_candidate_messages TO authenticated;
ALTER TABLE public.hr_candidate_messages ADD COLUMN IF NOT EXISTS body text;
ALTER TABLE public.hr_candidate_messages ADD COLUMN IF NOT EXISTS candidate_id uuid;
ALTER TABLE public.hr_candidate_messages ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_candidate_messages ADD COLUMN IF NOT EXISTS file_path text;
ALTER TABLE public.hr_candidate_messages ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.hr_candidate_messages ADD COLUMN IF NOT EXISTS kind text DEFAULT 'message'::text NOT NULL;
ALTER TABLE public.hr_candidate_messages ADD COLUMN IF NOT EXISTS sender text;
ALTER TABLE public.hr_candidate_messages ADD COLUMN IF NOT EXISTS sender_id uuid;
CREATE TABLE IF NOT EXISTS public.hr_candidates (
  application_ref text DEFAULT ('APP-'::text || upper(replace((gen_random_uuid())::text, '-'::text, ''::text))),
  assigned_recruiter uuid,
  availability text DEFAULT ''::text NOT NULL,
  candidate_user_id uuid,
  city text DEFAULT ''::text NOT NULL,
  course text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  created_by uuid,
  current_address text DEFAULT ''::text NOT NULL,
  current_ctc numeric,
  current_designation text DEFAULT ''::text NOT NULL,
  current_org text DEFAULT ''::text NOT NULL,
  dob date,
  email text DEFAULT ''::text NOT NULL,
  employee_user_id uuid,
  expected_ctc numeric,
  experience_years numeric,
  full_name text NOT NULL,
  gender text DEFAULT ''::text NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  institute_id uuid,
  interview_at timestamp with time zone,
  interviewer text DEFAULT ''::text NOT NULL,
  is_fresher boolean DEFAULT true NOT NULL,
  job_id uuid,
  joining_date date,
  languages text DEFAULT ''::text NOT NULL,
  notes text DEFAULT ''::text NOT NULL,
  notice_period text DEFAULT ''::text NOT NULL,
  offer_note text DEFAULT ''::text NOT NULL,
  offer_responded_at timestamp with time zone,
  offer_status text DEFAULT 'none'::text NOT NULL,
  offered_ctc numeric,
  passing_year integer,
  permanent_address text DEFAULT ''::text NOT NULL,
  phone text DEFAULT ''::text NOT NULL,
  pincode text DEFAULT ''::text NOT NULL,
  priority text DEFAULT 'normal'::text NOT NULL,
  probation_months integer,
  qualification text DEFAULT ''::text NOT NULL,
  rating integer,
  referral_code text DEFAULT ''::text NOT NULL,
  referral_conflict boolean DEFAULT false NOT NULL,
  referral_link_id uuid,
  referral_name text DEFAULT ''::text NOT NULL,
  rejection_reason text DEFAULT ''::text NOT NULL,
  resume_path text,
  score text DEFAULT ''::text NOT NULL,
  skills text DEFAULT ''::text NOT NULL,
  source text DEFAULT 'direct'::text NOT NULL,
  source_detail text DEFAULT ''::text NOT NULL,
  specialisation text DEFAULT ''::text NOT NULL,
  stage text DEFAULT 'applied'::text NOT NULL,
  state text DEFAULT ''::text NOT NULL,
  university text DEFAULT ''::text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  why_join text DEFAULT ''::text NOT NULL
);
GRANT ALL ON public.hr_candidates TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_candidates TO authenticated;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS application_ref text DEFAULT ('APP-'::text || upper(replace((gen_random_uuid())::text, '-'::text, ''::text)));
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS assigned_recruiter uuid;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS availability text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS candidate_user_id uuid;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS city text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS course text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS current_address text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS current_ctc numeric;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS current_designation text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS current_org text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS dob date;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS email text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS employee_user_id uuid;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS expected_ctc numeric;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS experience_years numeric;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS full_name text;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS gender text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS institute_id uuid;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS interview_at timestamp with time zone;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS interviewer text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS is_fresher boolean DEFAULT true NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS job_id uuid;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS joining_date date;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS languages text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS notes text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS notice_period text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS offer_note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS offer_responded_at timestamp with time zone;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS offer_status text DEFAULT 'none'::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS offered_ctc numeric;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS passing_year integer;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS permanent_address text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS phone text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS pincode text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS priority text DEFAULT 'normal'::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS probation_months integer;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS qualification text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS rating integer;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS referral_code text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS referral_conflict boolean DEFAULT false NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS referral_link_id uuid;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS referral_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS rejection_reason text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS resume_path text;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS score text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS skills text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS source text DEFAULT 'direct'::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS source_detail text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS specialisation text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS stage text DEFAULT 'applied'::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS state text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS university text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_candidates ADD COLUMN IF NOT EXISTS why_join text DEFAULT ''::text NOT NULL;
CREATE TABLE IF NOT EXISTS public.hr_employee_master (
  bank_last4 text DEFAULT ''::text NOT NULL,
  department text DEFAULT ''::text NOT NULL,
  designation text DEFAULT ''::text NOT NULL,
  emergency_contact text DEFAULT ''::text NOT NULL,
  employee_code text NOT NULL,
  employee_record_id uuid,
  employment_type text DEFAULT 'full_time'::text NOT NULL,
  full_name text NOT NULL,
  joining_date date,
  pan_last4 text DEFAULT ''::text NOT NULL,
  reporting_manager uuid,
  shift text DEFAULT 'General (10:00-18:30)'::text NOT NULL,
  status text DEFAULT 'active'::text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  user_id uuid NOT NULL,
  work_location text DEFAULT ''::text NOT NULL
);
GRANT ALL ON public.hr_employee_master TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_employee_master TO authenticated;
ALTER TABLE public.hr_employee_master ADD COLUMN IF NOT EXISTS bank_last4 text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_employee_master ADD COLUMN IF NOT EXISTS department text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_employee_master ADD COLUMN IF NOT EXISTS designation text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_employee_master ADD COLUMN IF NOT EXISTS emergency_contact text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_employee_master ADD COLUMN IF NOT EXISTS employee_code text;
ALTER TABLE public.hr_employee_master ADD COLUMN IF NOT EXISTS employee_record_id uuid;
ALTER TABLE public.hr_employee_master ADD COLUMN IF NOT EXISTS employment_type text DEFAULT 'full_time'::text NOT NULL;
ALTER TABLE public.hr_employee_master ADD COLUMN IF NOT EXISTS full_name text;
ALTER TABLE public.hr_employee_master ADD COLUMN IF NOT EXISTS joining_date date;
ALTER TABLE public.hr_employee_master ADD COLUMN IF NOT EXISTS pan_last4 text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_employee_master ADD COLUMN IF NOT EXISTS reporting_manager uuid;
ALTER TABLE public.hr_employee_master ADD COLUMN IF NOT EXISTS shift text DEFAULT 'General (10:00-18:30)'::text NOT NULL;
ALTER TABLE public.hr_employee_master ADD COLUMN IF NOT EXISTS status text DEFAULT 'active'::text NOT NULL;
ALTER TABLE public.hr_employee_master ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_employee_master ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.hr_employee_master ADD COLUMN IF NOT EXISTS work_location text DEFAULT ''::text NOT NULL;
CREATE TABLE IF NOT EXISTS public.hr_exits (
  assets_returned boolean DEFAULT false NOT NULL,
  fnf_amount numeric,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  last_working_day date,
  leave_encashment numeric DEFAULT 0 NOT NULL,
  other_dues numeric DEFAULT 0 NOT NULL,
  pending_salary numeric DEFAULT 0 NOT NULL,
  reason text DEFAULT ''::text NOT NULL,
  recoveries numeric DEFAULT 0 NOT NULL,
  resignation_date date DEFAULT CURRENT_DATE NOT NULL,
  settled_at timestamp with time zone,
  status text DEFAULT 'notice'::text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  user_id uuid NOT NULL
);
GRANT ALL ON public.hr_exits TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_exits TO authenticated;
ALTER TABLE public.hr_exits ADD COLUMN IF NOT EXISTS assets_returned boolean DEFAULT false NOT NULL;
ALTER TABLE public.hr_exits ADD COLUMN IF NOT EXISTS fnf_amount numeric;
ALTER TABLE public.hr_exits ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.hr_exits ADD COLUMN IF NOT EXISTS last_working_day date;
ALTER TABLE public.hr_exits ADD COLUMN IF NOT EXISTS leave_encashment numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_exits ADD COLUMN IF NOT EXISTS other_dues numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_exits ADD COLUMN IF NOT EXISTS pending_salary numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_exits ADD COLUMN IF NOT EXISTS reason text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_exits ADD COLUMN IF NOT EXISTS recoveries numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_exits ADD COLUMN IF NOT EXISTS resignation_date date DEFAULT CURRENT_DATE NOT NULL;
ALTER TABLE public.hr_exits ADD COLUMN IF NOT EXISTS settled_at timestamp with time zone;
ALTER TABLE public.hr_exits ADD COLUMN IF NOT EXISTS status text DEFAULT 'notice'::text NOT NULL;
ALTER TABLE public.hr_exits ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_exits ADD COLUMN IF NOT EXISTS user_id uuid;
CREATE TABLE IF NOT EXISTS public.hr_grievances (
  anonymous boolean DEFAULT true NOT NULL,
  category text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  details text NOT NULL,
  hr_response text,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  status text DEFAULT 'open'::text NOT NULL,
  submitted_by uuid,
  tracking_code text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.hr_grievances TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_grievances TO authenticated;
ALTER TABLE public.hr_grievances ADD COLUMN IF NOT EXISTS anonymous boolean DEFAULT true NOT NULL;
ALTER TABLE public.hr_grievances ADD COLUMN IF NOT EXISTS category text;
ALTER TABLE public.hr_grievances ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_grievances ADD COLUMN IF NOT EXISTS details text;
ALTER TABLE public.hr_grievances ADD COLUMN IF NOT EXISTS hr_response text;
ALTER TABLE public.hr_grievances ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.hr_grievances ADD COLUMN IF NOT EXISTS status text DEFAULT 'open'::text NOT NULL;
ALTER TABLE public.hr_grievances ADD COLUMN IF NOT EXISTS submitted_by uuid;
ALTER TABLE public.hr_grievances ADD COLUMN IF NOT EXISTS tracking_code text;
ALTER TABLE public.hr_grievances ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.hr_holidays (
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  day date NOT NULL,
  kind text DEFAULT ''::text NOT NULL,
  name text NOT NULL
);
GRANT ALL ON public.hr_holidays TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_holidays TO authenticated;
ALTER TABLE public.hr_holidays ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_holidays ADD COLUMN IF NOT EXISTS day date;
ALTER TABLE public.hr_holidays ADD COLUMN IF NOT EXISTS kind text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_holidays ADD COLUMN IF NOT EXISTS name text;
CREATE TABLE IF NOT EXISTS public.hr_institute_members (
  active boolean DEFAULT true NOT NULL,
  added_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  institute_id uuid NOT NULL,
  user_id uuid NOT NULL
);
GRANT ALL ON public.hr_institute_members TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_institute_members TO authenticated;
ALTER TABLE public.hr_institute_members ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.hr_institute_members ADD COLUMN IF NOT EXISTS added_by uuid;
ALTER TABLE public.hr_institute_members ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_institute_members ADD COLUMN IF NOT EXISTS institute_id uuid;
ALTER TABLE public.hr_institute_members ADD COLUMN IF NOT EXISTS user_id uuid;
CREATE TABLE IF NOT EXISTS public.hr_institutes (
  active boolean DEFAULT true NOT NULL,
  city text DEFAULT ''::text NOT NULL,
  contact_name text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  created_by uuid,
  email text DEFAULT ''::text NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  kind text DEFAULT 'message'::text NOT NULL,
  name text NOT NULL,
  phone text DEFAULT ''::text NOT NULL,
  partner_code text DEFAULT ('INST-'::text || upper(substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 6))) NOT NULL,
  mou_accepted_at timestamp with time zone,
  mou_accepted_name text DEFAULT ''::text NOT NULL
);
GRANT ALL ON public.hr_institutes TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_institutes TO authenticated;
ALTER TABLE public.hr_institutes ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.hr_institutes ADD COLUMN IF NOT EXISTS city text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_institutes ADD COLUMN IF NOT EXISTS contact_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_institutes ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_institutes ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.hr_institutes ADD COLUMN IF NOT EXISTS email text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_institutes ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.hr_institutes ADD COLUMN IF NOT EXISTS kind text DEFAULT 'message'::text NOT NULL;
ALTER TABLE public.hr_institutes ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.hr_institutes ADD COLUMN IF NOT EXISTS phone text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_institutes ADD COLUMN IF NOT EXISTS partner_code text DEFAULT ('INST-'::text || upper(substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 6))) NOT NULL;
ALTER TABLE public.hr_institutes ADD COLUMN IF NOT EXISTS mou_accepted_at timestamp with time zone;
ALTER TABLE public.hr_institutes ADD COLUMN IF NOT EXISTS mou_accepted_name text DEFAULT ''::text NOT NULL;
CREATE TABLE IF NOT EXISTS public.hr_interview_rounds (
  candidate_feedback text DEFAULT ''::text NOT NULL,
  candidate_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  created_by uuid,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  internal_feedback text DEFAULT ''::text NOT NULL,
  interviewer_name text DEFAULT ''::text NOT NULL,
  interviewer_user_id uuid,
  location_or_link text DEFAULT ''::text NOT NULL,
  mode text DEFAULT ''::text NOT NULL,
  recommendation text DEFAULT ''::text NOT NULL,
  round_type text NOT NULL,
  scheduled_at timestamp with time zone NOT NULL,
  score numeric,
  status text DEFAULT 'scheduled'::text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.hr_interview_rounds TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_interview_rounds TO authenticated;
ALTER TABLE public.hr_interview_rounds ADD COLUMN IF NOT EXISTS candidate_feedback text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_interview_rounds ADD COLUMN IF NOT EXISTS candidate_id uuid;
ALTER TABLE public.hr_interview_rounds ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_interview_rounds ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.hr_interview_rounds ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.hr_interview_rounds ADD COLUMN IF NOT EXISTS internal_feedback text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_interview_rounds ADD COLUMN IF NOT EXISTS interviewer_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_interview_rounds ADD COLUMN IF NOT EXISTS interviewer_user_id uuid;
ALTER TABLE public.hr_interview_rounds ADD COLUMN IF NOT EXISTS location_or_link text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_interview_rounds ADD COLUMN IF NOT EXISTS mode text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_interview_rounds ADD COLUMN IF NOT EXISTS recommendation text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_interview_rounds ADD COLUMN IF NOT EXISTS round_type text;
ALTER TABLE public.hr_interview_rounds ADD COLUMN IF NOT EXISTS scheduled_at timestamp with time zone;
ALTER TABLE public.hr_interview_rounds ADD COLUMN IF NOT EXISTS score numeric;
ALTER TABLE public.hr_interview_rounds ADD COLUMN IF NOT EXISTS status text DEFAULT 'scheduled'::text NOT NULL;
ALTER TABLE public.hr_interview_rounds ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.hr_job_openings (
  apply_end date,
  apply_start date,
  approved_at timestamp with time zone,
  approved_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  created_by uuid,
  department text DEFAULT ''::text NOT NULL,
  description text DEFAULT ''::text NOT NULL,
  designation text DEFAULT ''::text NOT NULL,
  employment_type text DEFAULT 'full_time'::text NOT NULL,
  experience_required text DEFAULT ''::text NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  job_code text DEFAULT upper(substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 12)) NOT NULL,
  location text DEFAULT ''::text NOT NULL,
  openings integer DEFAULT 1 NOT NULL,
  qualification text DEFAULT ''::text NOT NULL,
  recruiter_id uuid,
  reporting_manager text DEFAULT ''::text NOT NULL,
  required_docs text DEFAULT ''::text NOT NULL,
  responsibilities text DEFAULT ''::text NOT NULL,
  salary_range text DEFAULT ''::text NOT NULL,
  selection_process text DEFAULT ''::text NOT NULL,
  show_salary boolean DEFAULT false NOT NULL,
  skills text DEFAULT ''::text NOT NULL,
  status text DEFAULT 'draft'::text NOT NULL,
  title text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  visibility text DEFAULT 'public'::text NOT NULL,
  work_mode text DEFAULT 'office'::text NOT NULL,
  working_days text DEFAULT ''::text NOT NULL,
  working_hours text DEFAULT ''::text NOT NULL
);
GRANT ALL ON public.hr_job_openings TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_job_openings TO authenticated;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS apply_end date;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS apply_start date;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS approved_at timestamp with time zone;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS approved_by uuid;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS department text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS description text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS designation text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS employment_type text DEFAULT 'full_time'::text NOT NULL;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS experience_required text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS job_code text DEFAULT upper(substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 12)) NOT NULL;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS location text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS openings integer DEFAULT 1 NOT NULL;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS qualification text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS recruiter_id uuid;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS reporting_manager text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS required_docs text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS responsibilities text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS salary_range text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS selection_process text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS show_salary boolean DEFAULT false NOT NULL;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS skills text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS status text DEFAULT 'draft'::text NOT NULL;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS visibility text DEFAULT 'public'::text NOT NULL;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS work_mode text DEFAULT 'office'::text NOT NULL;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS working_days text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_job_openings ADD COLUMN IF NOT EXISTS working_hours text DEFAULT ''::text NOT NULL;
CREATE TABLE IF NOT EXISTS public.hr_letter_templates (
  active boolean DEFAULT true NOT NULL,
  body text NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  kind text DEFAULT 'message'::text NOT NULL,
  name text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.hr_letter_templates TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_letter_templates TO authenticated;
ALTER TABLE public.hr_letter_templates ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.hr_letter_templates ADD COLUMN IF NOT EXISTS body text;
ALTER TABLE public.hr_letter_templates ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.hr_letter_templates ADD COLUMN IF NOT EXISTS kind text DEFAULT 'message'::text NOT NULL;
ALTER TABLE public.hr_letter_templates ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.hr_letter_templates ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.hr_letters (
  body text NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  issued_at timestamp with time zone DEFAULT now() NOT NULL,
  issued_by uuid,
  kind text NOT NULL,
  ref_no text,
  title text NOT NULL,
  user_id uuid NOT NULL
);
GRANT ALL ON public.hr_letters TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_letters TO authenticated;
ALTER TABLE public.hr_letters ADD COLUMN IF NOT EXISTS body text;
ALTER TABLE public.hr_letters ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.hr_letters ADD COLUMN IF NOT EXISTS issued_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_letters ADD COLUMN IF NOT EXISTS issued_by uuid;
ALTER TABLE public.hr_letters ADD COLUMN IF NOT EXISTS kind text;
ALTER TABLE public.hr_letters ADD COLUMN IF NOT EXISTS ref_no text;
ALTER TABLE public.hr_letters ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.hr_letters ADD COLUMN IF NOT EXISTS user_id uuid;
CREATE TABLE IF NOT EXISTS public.hr_onboarding_tasks (
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  done boolean DEFAULT false NOT NULL,
  done_at timestamp with time zone,
  done_by uuid,
  employee_id text NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  sort integer DEFAULT 0 NOT NULL,
  task text NOT NULL
);
GRANT ALL ON public.hr_onboarding_tasks TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_onboarding_tasks TO authenticated;
ALTER TABLE public.hr_onboarding_tasks ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_onboarding_tasks ADD COLUMN IF NOT EXISTS done boolean DEFAULT false NOT NULL;
ALTER TABLE public.hr_onboarding_tasks ADD COLUMN IF NOT EXISTS done_at timestamp with time zone;
ALTER TABLE public.hr_onboarding_tasks ADD COLUMN IF NOT EXISTS done_by uuid;
ALTER TABLE public.hr_onboarding_tasks ADD COLUMN IF NOT EXISTS employee_id text;
ALTER TABLE public.hr_onboarding_tasks ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.hr_onboarding_tasks ADD COLUMN IF NOT EXISTS sort integer DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_onboarding_tasks ADD COLUMN IF NOT EXISTS task text;
CREATE TABLE IF NOT EXISTS public.hr_payslip_items (
  advance_id uuid,
  amount numeric NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  kind text NOT NULL,
  label text DEFAULT ''::text NOT NULL,
  payslip_id uuid NOT NULL,
  request_id uuid,
  user_id uuid NOT NULL
);
GRANT ALL ON public.hr_payslip_items TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_payslip_items TO authenticated;
ALTER TABLE public.hr_payslip_items ADD COLUMN IF NOT EXISTS advance_id uuid;
ALTER TABLE public.hr_payslip_items ADD COLUMN IF NOT EXISTS amount numeric;
ALTER TABLE public.hr_payslip_items ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_payslip_items ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.hr_payslip_items ADD COLUMN IF NOT EXISTS kind text;
ALTER TABLE public.hr_payslip_items ADD COLUMN IF NOT EXISTS label text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_payslip_items ADD COLUMN IF NOT EXISTS payslip_id uuid;
ALTER TABLE public.hr_payslip_items ADD COLUMN IF NOT EXISTS request_id uuid;
ALTER TABLE public.hr_payslip_items ADD COLUMN IF NOT EXISTS user_id uuid;
CREATE TABLE IF NOT EXISTS public.hr_payslips (
  advance_recovery numeric DEFAULT 0 NOT NULL,
  allowances numeric DEFAULT 0 NOT NULL,
  basic numeric DEFAULT 0 NOT NULL,
  created_by uuid,
  deductions numeric DEFAULT 0 NOT NULL,
  gross numeric DEFAULT 0 NOT NULL,
  hra numeric DEFAULT 0 NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  incentive numeric DEFAULT 0 NOT NULL,
  lop_amount numeric DEFAULT 0 NOT NULL,
  lop_days numeric DEFAULT 0 NOT NULL,
  month date NOT NULL,
  net numeric DEFAULT 0 NOT NULL,
  paid_ref text DEFAULT ''::text NOT NULL,
  reimbursement numeric DEFAULT 0 NOT NULL,
  status text DEFAULT 'draft'::text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  user_id uuid NOT NULL,
  pazy_card numeric DEFAULT 0 NOT NULL
);
GRANT ALL ON public.hr_payslips TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_payslips TO authenticated;
ALTER TABLE public.hr_payslips ADD COLUMN IF NOT EXISTS advance_recovery numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_payslips ADD COLUMN IF NOT EXISTS allowances numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_payslips ADD COLUMN IF NOT EXISTS basic numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_payslips ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.hr_payslips ADD COLUMN IF NOT EXISTS deductions numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_payslips ADD COLUMN IF NOT EXISTS gross numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_payslips ADD COLUMN IF NOT EXISTS hra numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_payslips ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.hr_payslips ADD COLUMN IF NOT EXISTS incentive numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_payslips ADD COLUMN IF NOT EXISTS lop_amount numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_payslips ADD COLUMN IF NOT EXISTS lop_days numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_payslips ADD COLUMN IF NOT EXISTS month date;
ALTER TABLE public.hr_payslips ADD COLUMN IF NOT EXISTS net numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_payslips ADD COLUMN IF NOT EXISTS paid_ref text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_payslips ADD COLUMN IF NOT EXISTS reimbursement numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_payslips ADD COLUMN IF NOT EXISTS status text DEFAULT 'draft'::text NOT NULL;
ALTER TABLE public.hr_payslips ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_payslips ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.hr_payslips ADD COLUMN IF NOT EXISTS pazy_card numeric DEFAULT 0 NOT NULL;
CREATE TABLE IF NOT EXISTS public.hr_referral_links (
  active boolean DEFAULT true NOT NULL,
  clicks integer DEFAULT 0 NOT NULL,
  code text NOT NULL,
  commission_amount numeric DEFAULT 0 NOT NULL,
  coordinator_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  created_by uuid,
  expires_at timestamp with time zone,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  institute_id uuid,
  job_id uuid,
  kind text NOT NULL,
  owner_contact text DEFAULT ''::text NOT NULL,
  owner_name text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.hr_referral_links TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_referral_links TO authenticated;
ALTER TABLE public.hr_referral_links ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.hr_referral_links ADD COLUMN IF NOT EXISTS clicks integer DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_referral_links ADD COLUMN IF NOT EXISTS code text;
ALTER TABLE public.hr_referral_links ADD COLUMN IF NOT EXISTS commission_amount numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_referral_links ADD COLUMN IF NOT EXISTS coordinator_id uuid;
ALTER TABLE public.hr_referral_links ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_referral_links ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.hr_referral_links ADD COLUMN IF NOT EXISTS expires_at timestamp with time zone;
ALTER TABLE public.hr_referral_links ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.hr_referral_links ADD COLUMN IF NOT EXISTS institute_id uuid;
ALTER TABLE public.hr_referral_links ADD COLUMN IF NOT EXISTS job_id uuid;
ALTER TABLE public.hr_referral_links ADD COLUMN IF NOT EXISTS kind text;
ALTER TABLE public.hr_referral_links ADD COLUMN IF NOT EXISTS owner_contact text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_referral_links ADD COLUMN IF NOT EXISTS owner_name text;
ALTER TABLE public.hr_referral_links ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.hr_referral_payouts (
  amount numeric NOT NULL,
  candidate_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  link_id uuid,
  note text DEFAULT ''::text NOT NULL,
  paid_reference text DEFAULT ''::text NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_by uuid
);
GRANT ALL ON public.hr_referral_payouts TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_referral_payouts TO authenticated;
ALTER TABLE public.hr_referral_payouts ADD COLUMN IF NOT EXISTS amount numeric;
ALTER TABLE public.hr_referral_payouts ADD COLUMN IF NOT EXISTS candidate_id uuid;
ALTER TABLE public.hr_referral_payouts ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_referral_payouts ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.hr_referral_payouts ADD COLUMN IF NOT EXISTS link_id uuid;
ALTER TABLE public.hr_referral_payouts ADD COLUMN IF NOT EXISTS note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_referral_payouts ADD COLUMN IF NOT EXISTS paid_reference text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_referral_payouts ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending'::text NOT NULL;
ALTER TABLE public.hr_referral_payouts ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_referral_payouts ADD COLUMN IF NOT EXISTS updated_by uuid;
CREATE TABLE IF NOT EXISTS public.hr_roster (
  day date NOT NULL,
  note text DEFAULT ''::text NOT NULL,
  shift_code text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_by uuid,
  user_id uuid NOT NULL
);
GRANT ALL ON public.hr_roster TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_roster TO authenticated;
ALTER TABLE public.hr_roster ADD COLUMN IF NOT EXISTS day date;
ALTER TABLE public.hr_roster ADD COLUMN IF NOT EXISTS note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_roster ADD COLUMN IF NOT EXISTS shift_code text;
ALTER TABLE public.hr_roster ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_roster ADD COLUMN IF NOT EXISTS updated_by uuid;
ALTER TABLE public.hr_roster ADD COLUMN IF NOT EXISTS user_id uuid;
CREATE TABLE IF NOT EXISTS public.hr_salary_structures (
  allowances numeric DEFAULT 0 NOT NULL,
  basic numeric DEFAULT 0 NOT NULL,
  deductions numeric DEFAULT 0 NOT NULL,
  effective_from date DEFAULT CURRENT_DATE NOT NULL,
  hra numeric DEFAULT 0 NOT NULL,
  monthly_gross numeric DEFAULT 0 NOT NULL,
  note text DEFAULT ''::text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_by uuid,
  user_id uuid NOT NULL,
  conveyance numeric DEFAULT 0 NOT NULL,
  special_allowance numeric DEFAULT 0 NOT NULL,
  wfh_desk numeric DEFAULT 0 NOT NULL,
  mobile_recharge numeric DEFAULT 0 NOT NULL,
  other_allowances numeric DEFAULT 0 NOT NULL,
  performance_incentive numeric DEFAULT 0 NOT NULL,
  pazy_card numeric DEFAULT 0 NOT NULL,
  medical_cover numeric DEFAULT 0 NOT NULL,
  life_cover numeric DEFAULT 0 NOT NULL,
  net_pay numeric DEFAULT 0 NOT NULL
);
GRANT ALL ON public.hr_salary_structures TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_salary_structures TO authenticated;
ALTER TABLE public.hr_salary_structures ADD COLUMN IF NOT EXISTS allowances numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_salary_structures ADD COLUMN IF NOT EXISTS basic numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_salary_structures ADD COLUMN IF NOT EXISTS deductions numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_salary_structures ADD COLUMN IF NOT EXISTS effective_from date DEFAULT CURRENT_DATE NOT NULL;
ALTER TABLE public.hr_salary_structures ADD COLUMN IF NOT EXISTS hra numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_salary_structures ADD COLUMN IF NOT EXISTS monthly_gross numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_salary_structures ADD COLUMN IF NOT EXISTS note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.hr_salary_structures ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.hr_salary_structures ADD COLUMN IF NOT EXISTS updated_by uuid;
ALTER TABLE public.hr_salary_structures ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.hr_salary_structures ADD COLUMN IF NOT EXISTS conveyance numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_salary_structures ADD COLUMN IF NOT EXISTS special_allowance numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_salary_structures ADD COLUMN IF NOT EXISTS wfh_desk numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_salary_structures ADD COLUMN IF NOT EXISTS mobile_recharge numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_salary_structures ADD COLUMN IF NOT EXISTS other_allowances numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_salary_structures ADD COLUMN IF NOT EXISTS performance_incentive numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_salary_structures ADD COLUMN IF NOT EXISTS pazy_card numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_salary_structures ADD COLUMN IF NOT EXISTS medical_cover numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_salary_structures ADD COLUMN IF NOT EXISTS life_cover numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_salary_structures ADD COLUMN IF NOT EXISTS net_pay numeric DEFAULT 0 NOT NULL;
CREATE TABLE IF NOT EXISTS public.hr_settings (
  card_color text DEFAULT '#B5121B'::text NOT NULL,
  card_footer text DEFAULT 'RILOYD'::text NOT NULL,
  id boolean DEFAULT true NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.hr_settings TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_settings TO authenticated;
ALTER TABLE public.hr_settings ADD COLUMN IF NOT EXISTS card_color text DEFAULT '#B5121B'::text NOT NULL;
ALTER TABLE public.hr_settings ADD COLUMN IF NOT EXISTS card_footer text DEFAULT 'RILOYD'::text NOT NULL;
ALTER TABLE public.hr_settings ADD COLUMN IF NOT EXISTS id boolean DEFAULT true NOT NULL;
ALTER TABLE public.hr_settings ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.hr_shifts (
  active boolean DEFAULT true NOT NULL,
  code text NOT NULL,
  end_time time without time zone,
  is_off boolean DEFAULT false NOT NULL,
  name text NOT NULL,
  sort_order numeric DEFAULT 0 NOT NULL,
  start_time time without time zone
);
GRANT ALL ON public.hr_shifts TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_shifts TO authenticated;
ALTER TABLE public.hr_shifts ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.hr_shifts ADD COLUMN IF NOT EXISTS code text;
ALTER TABLE public.hr_shifts ADD COLUMN IF NOT EXISTS end_time time without time zone;
ALTER TABLE public.hr_shifts ADD COLUMN IF NOT EXISTS is_off boolean DEFAULT false NOT NULL;
ALTER TABLE public.hr_shifts ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.hr_shifts ADD COLUMN IF NOT EXISTS sort_order numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.hr_shifts ADD COLUMN IF NOT EXISTS start_time time without time zone;
CREATE TABLE IF NOT EXISTS public.integration_connections (
  provider text NOT NULL,
  config jsonb DEFAULT '{}'::jsonb NOT NULL,
  secret_cipher text DEFAULT ''::text NOT NULL,
  enabled boolean DEFAULT true NOT NULL,
  status text DEFAULT 'disconnected'::text NOT NULL,
  last_error text DEFAULT ''::text NOT NULL,
  last_tested_at timestamp with time zone,
  last_sync_at timestamp with time zone,
  connected_at timestamp with time zone,
  connected_by uuid,
  updated_by uuid,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.integration_connections TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.integration_connections TO authenticated;
ALTER TABLE public.integration_connections ADD COLUMN IF NOT EXISTS provider text;
ALTER TABLE public.integration_connections ADD COLUMN IF NOT EXISTS config jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.integration_connections ADD COLUMN IF NOT EXISTS secret_cipher text DEFAULT ''::text NOT NULL;
ALTER TABLE public.integration_connections ADD COLUMN IF NOT EXISTS enabled boolean DEFAULT true NOT NULL;
ALTER TABLE public.integration_connections ADD COLUMN IF NOT EXISTS status text DEFAULT 'disconnected'::text NOT NULL;
ALTER TABLE public.integration_connections ADD COLUMN IF NOT EXISTS last_error text DEFAULT ''::text NOT NULL;
ALTER TABLE public.integration_connections ADD COLUMN IF NOT EXISTS last_tested_at timestamp with time zone;
ALTER TABLE public.integration_connections ADD COLUMN IF NOT EXISTS last_sync_at timestamp with time zone;
ALTER TABLE public.integration_connections ADD COLUMN IF NOT EXISTS connected_at timestamp with time zone;
ALTER TABLE public.integration_connections ADD COLUMN IF NOT EXISTS connected_by uuid;
ALTER TABLE public.integration_connections ADD COLUMN IF NOT EXISTS updated_by uuid;
ALTER TABLE public.integration_connections ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.integration_connections ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.integration_sync_logs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  provider text NOT NULL,
  action text DEFAULT 'sync'::text NOT NULL,
  ok boolean NOT NULL,
  message text DEFAULT ''::text NOT NULL,
  items integer DEFAULT 0 NOT NULL,
  actor_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.integration_sync_logs TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.integration_sync_logs TO authenticated;
ALTER TABLE public.integration_sync_logs ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.integration_sync_logs ADD COLUMN IF NOT EXISTS provider text;
ALTER TABLE public.integration_sync_logs ADD COLUMN IF NOT EXISTS action text DEFAULT 'sync'::text NOT NULL;
ALTER TABLE public.integration_sync_logs ADD COLUMN IF NOT EXISTS ok boolean;
ALTER TABLE public.integration_sync_logs ADD COLUMN IF NOT EXISTS message text DEFAULT ''::text NOT NULL;
ALTER TABLE public.integration_sync_logs ADD COLUMN IF NOT EXISTS items integer DEFAULT 0 NOT NULL;
ALTER TABLE public.integration_sync_logs ADD COLUMN IF NOT EXISTS actor_id uuid;
ALTER TABLE public.integration_sync_logs ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.inv_activity (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  funding_id uuid,
  bid_id uuid,
  actor_user_id uuid,
  action text NOT NULL,
  detail jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.inv_activity TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inv_activity TO authenticated;
ALTER TABLE public.inv_activity ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.inv_activity ADD COLUMN IF NOT EXISTS funding_id uuid;
ALTER TABLE public.inv_activity ADD COLUMN IF NOT EXISTS bid_id uuid;
ALTER TABLE public.inv_activity ADD COLUMN IF NOT EXISTS actor_user_id uuid;
ALTER TABLE public.inv_activity ADD COLUMN IF NOT EXISTS action text;
ALTER TABLE public.inv_activity ADD COLUMN IF NOT EXISTS detail jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.inv_activity ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.inv_bids (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  deal_code text NOT NULL,
  funding_id uuid NOT NULL,
  investor_user_id uuid NOT NULL,
  amount numeric NOT NULL,
  equity numeric NOT NULL,
  pre_money numeric NOT NULL,
  post_money numeric NOT NULL,
  investment_type text DEFAULT 'equity'::text NOT NULL,
  conditions text,
  timeline text,
  offer_expiry date,
  status text DEFAULT 'rm_review'::text NOT NULL,
  shortlisted boolean DEFAULT false NOT NULL,
  counter_offer jsonb,
  closure_checklist jsonb DEFAULT '{}'::jsonb NOT NULL,
  identity_revealed boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.inv_bids TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inv_bids TO authenticated;
ALTER TABLE public.inv_bids ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.inv_bids ADD COLUMN IF NOT EXISTS deal_code text;
ALTER TABLE public.inv_bids ADD COLUMN IF NOT EXISTS funding_id uuid;
ALTER TABLE public.inv_bids ADD COLUMN IF NOT EXISTS investor_user_id uuid;
ALTER TABLE public.inv_bids ADD COLUMN IF NOT EXISTS amount numeric;
ALTER TABLE public.inv_bids ADD COLUMN IF NOT EXISTS equity numeric;
ALTER TABLE public.inv_bids ADD COLUMN IF NOT EXISTS pre_money numeric;
ALTER TABLE public.inv_bids ADD COLUMN IF NOT EXISTS post_money numeric;
ALTER TABLE public.inv_bids ADD COLUMN IF NOT EXISTS investment_type text DEFAULT 'equity'::text NOT NULL;
ALTER TABLE public.inv_bids ADD COLUMN IF NOT EXISTS conditions text;
ALTER TABLE public.inv_bids ADD COLUMN IF NOT EXISTS timeline text;
ALTER TABLE public.inv_bids ADD COLUMN IF NOT EXISTS offer_expiry date;
ALTER TABLE public.inv_bids ADD COLUMN IF NOT EXISTS status text DEFAULT 'rm_review'::text NOT NULL;
ALTER TABLE public.inv_bids ADD COLUMN IF NOT EXISTS shortlisted boolean DEFAULT false NOT NULL;
ALTER TABLE public.inv_bids ADD COLUMN IF NOT EXISTS counter_offer jsonb;
ALTER TABLE public.inv_bids ADD COLUMN IF NOT EXISTS closure_checklist jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.inv_bids ADD COLUMN IF NOT EXISTS identity_revealed boolean DEFAULT false NOT NULL;
ALTER TABLE public.inv_bids ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.inv_bids ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.inv_cap_table_entries (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  funding_id uuid NOT NULL,
  holder_name text NOT NULL,
  holder_type text NOT NULL,
  shares numeric NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.inv_cap_table_entries TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inv_cap_table_entries TO authenticated;
ALTER TABLE public.inv_cap_table_entries ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.inv_cap_table_entries ADD COLUMN IF NOT EXISTS funding_id uuid;
ALTER TABLE public.inv_cap_table_entries ADD COLUMN IF NOT EXISTS holder_name text;
ALTER TABLE public.inv_cap_table_entries ADD COLUMN IF NOT EXISTS holder_type text;
ALTER TABLE public.inv_cap_table_entries ADD COLUMN IF NOT EXISTS shares numeric;
ALTER TABLE public.inv_cap_table_entries ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.inv_cap_table_entries ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.inv_documents (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  funding_id uuid NOT NULL,
  owner_user_id uuid NOT NULL,
  name text NOT NULL,
  kind text DEFAULT 'other'::text NOT NULL,
  file_path text NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  disclosure_consent boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.inv_documents TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inv_documents TO authenticated;
ALTER TABLE public.inv_documents ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.inv_documents ADD COLUMN IF NOT EXISTS funding_id uuid;
ALTER TABLE public.inv_documents ADD COLUMN IF NOT EXISTS owner_user_id uuid;
ALTER TABLE public.inv_documents ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.inv_documents ADD COLUMN IF NOT EXISTS kind text DEFAULT 'other'::text NOT NULL;
ALTER TABLE public.inv_documents ADD COLUMN IF NOT EXISTS file_path text;
ALTER TABLE public.inv_documents ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending'::text NOT NULL;
ALTER TABLE public.inv_documents ADD COLUMN IF NOT EXISTS disclosure_consent boolean DEFAULT false NOT NULL;
ALTER TABLE public.inv_documents ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.inv_documents ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.inv_finance (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  bid_id uuid NOT NULL,
  kind text DEFAULT 'receipt'::text NOT NULL,
  amount numeric NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  reference text,
  note text,
  recorded_by uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  escrow_status text DEFAULT 'not_applicable'::text NOT NULL,
  utr text,
  expected_at timestamp with time zone,
  confirmed_at timestamp with time zone
);
GRANT ALL ON public.inv_finance TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inv_finance TO authenticated;
ALTER TABLE public.inv_finance ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.inv_finance ADD COLUMN IF NOT EXISTS bid_id uuid;
ALTER TABLE public.inv_finance ADD COLUMN IF NOT EXISTS kind text DEFAULT 'receipt'::text NOT NULL;
ALTER TABLE public.inv_finance ADD COLUMN IF NOT EXISTS amount numeric;
ALTER TABLE public.inv_finance ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending'::text NOT NULL;
ALTER TABLE public.inv_finance ADD COLUMN IF NOT EXISTS reference text;
ALTER TABLE public.inv_finance ADD COLUMN IF NOT EXISTS note text;
ALTER TABLE public.inv_finance ADD COLUMN IF NOT EXISTS recorded_by uuid;
ALTER TABLE public.inv_finance ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.inv_finance ADD COLUMN IF NOT EXISTS escrow_status text DEFAULT 'not_applicable'::text NOT NULL;
ALTER TABLE public.inv_finance ADD COLUMN IF NOT EXISTS utr text;
ALTER TABLE public.inv_finance ADD COLUMN IF NOT EXISTS expected_at timestamp with time zone;
ALTER TABLE public.inv_finance ADD COLUMN IF NOT EXISTS confirmed_at timestamp with time zone;
CREATE TABLE IF NOT EXISTS public.inv_funding (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  client_id uuid NOT NULL,
  owner_user_id uuid NOT NULL,
  startup_name text NOT NULL,
  registration_id text,
  industry text,
  stage text,
  location text,
  overview text,
  profile jsonb DEFAULT '{}'::jsonb NOT NULL,
  pitch_deck jsonb DEFAULT '{}'::jsonb NOT NULL,
  funding_required numeric DEFAULT 0 NOT NULL,
  minimum_investment numeric DEFAULT 0 NOT NULL,
  maximum_investment numeric DEFAULT 0 NOT NULL,
  equity_min numeric,
  equity_max numeric,
  proposed_valuation numeric DEFAULT 0 NOT NULL,
  investment_type text,
  status text DEFAULT 'draft'::text NOT NULL,
  verification_status text DEFAULT 'non_verified'::text NOT NULL,
  admin_approved boolean DEFAULT false NOT NULL,
  rm_user_id uuid,
  published_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  pitch_video_path text,
  pitch_video_name text,
  public_share_enabled boolean DEFAULT false NOT NULL,
  share_token_hash text
);
GRANT ALL ON public.inv_funding TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inv_funding TO authenticated;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS client_id uuid;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS owner_user_id uuid;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS startup_name text;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS registration_id text;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS industry text;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS stage text;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS location text;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS overview text;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS profile jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS pitch_deck jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS funding_required numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS minimum_investment numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS maximum_investment numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS equity_min numeric;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS equity_max numeric;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS proposed_valuation numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS investment_type text;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS status text DEFAULT 'draft'::text NOT NULL;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS verification_status text DEFAULT 'non_verified'::text NOT NULL;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS admin_approved boolean DEFAULT false NOT NULL;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS rm_user_id uuid;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS published_at timestamp with time zone;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS pitch_video_path text;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS pitch_video_name text;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS public_share_enabled boolean DEFAULT false NOT NULL;
ALTER TABLE public.inv_funding ADD COLUMN IF NOT EXISTS share_token_hash text;
CREATE TABLE IF NOT EXISTS public.inv_interests (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  funding_id uuid NOT NULL,
  investor_user_id uuid NOT NULL,
  kind text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.inv_interests TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inv_interests TO authenticated;
ALTER TABLE public.inv_interests ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.inv_interests ADD COLUMN IF NOT EXISTS funding_id uuid;
ALTER TABLE public.inv_interests ADD COLUMN IF NOT EXISTS investor_user_id uuid;
ALTER TABLE public.inv_interests ADD COLUMN IF NOT EXISTS kind text;
ALTER TABLE public.inv_interests ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.inv_investors (
  user_id uuid NOT NULL,
  investor_code text NOT NULL,
  full_name text NOT NULL,
  organization text,
  investor_type text DEFAULT 'Individual Investor'::text NOT NULL,
  phone text,
  pan text,
  registration_id text,
  address text,
  experience text,
  industries text[] DEFAULT '{}'::text[] NOT NULL,
  preferred_stages text[] DEFAULT '{}'::text[] NOT NULL,
  geography text,
  min_ticket numeric DEFAULT 0 NOT NULL,
  max_ticket numeric DEFAULT 0 NOT NULL,
  risk_preference text,
  kyc_document_path text,
  status text DEFAULT 'pending'::text NOT NULL,
  verification_note text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.inv_investors TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inv_investors TO authenticated;
ALTER TABLE public.inv_investors ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.inv_investors ADD COLUMN IF NOT EXISTS investor_code text;
ALTER TABLE public.inv_investors ADD COLUMN IF NOT EXISTS full_name text;
ALTER TABLE public.inv_investors ADD COLUMN IF NOT EXISTS organization text;
ALTER TABLE public.inv_investors ADD COLUMN IF NOT EXISTS investor_type text DEFAULT 'Individual Investor'::text NOT NULL;
ALTER TABLE public.inv_investors ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE public.inv_investors ADD COLUMN IF NOT EXISTS pan text;
ALTER TABLE public.inv_investors ADD COLUMN IF NOT EXISTS registration_id text;
ALTER TABLE public.inv_investors ADD COLUMN IF NOT EXISTS address text;
ALTER TABLE public.inv_investors ADD COLUMN IF NOT EXISTS experience text;
ALTER TABLE public.inv_investors ADD COLUMN IF NOT EXISTS industries text[] DEFAULT '{}'::text[] NOT NULL;
ALTER TABLE public.inv_investors ADD COLUMN IF NOT EXISTS preferred_stages text[] DEFAULT '{}'::text[] NOT NULL;
ALTER TABLE public.inv_investors ADD COLUMN IF NOT EXISTS geography text;
ALTER TABLE public.inv_investors ADD COLUMN IF NOT EXISTS min_ticket numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.inv_investors ADD COLUMN IF NOT EXISTS max_ticket numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.inv_investors ADD COLUMN IF NOT EXISTS risk_preference text;
ALTER TABLE public.inv_investors ADD COLUMN IF NOT EXISTS kyc_document_path text;
ALTER TABLE public.inv_investors ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending'::text NOT NULL;
ALTER TABLE public.inv_investors ADD COLUMN IF NOT EXISTS verification_note text;
ALTER TABLE public.inv_investors ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.inv_investors ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.inv_questions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  funding_id uuid NOT NULL,
  investor_user_id uuid NOT NULL,
  section text,
  question text NOT NULL,
  answer text,
  question_status text DEFAULT 'rm_review'::text NOT NULL,
  answer_status text DEFAULT 'not_answered'::text NOT NULL,
  moderated_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.inv_questions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.inv_questions TO authenticated;
ALTER TABLE public.inv_questions ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.inv_questions ADD COLUMN IF NOT EXISTS funding_id uuid;
ALTER TABLE public.inv_questions ADD COLUMN IF NOT EXISTS investor_user_id uuid;
ALTER TABLE public.inv_questions ADD COLUMN IF NOT EXISTS section text;
ALTER TABLE public.inv_questions ADD COLUMN IF NOT EXISTS question text;
ALTER TABLE public.inv_questions ADD COLUMN IF NOT EXISTS answer text;
ALTER TABLE public.inv_questions ADD COLUMN IF NOT EXISTS question_status text DEFAULT 'rm_review'::text NOT NULL;
ALTER TABLE public.inv_questions ADD COLUMN IF NOT EXISTS answer_status text DEFAULT 'not_answered'::text NOT NULL;
ALTER TABLE public.inv_questions ADD COLUMN IF NOT EXISTS moderated_by uuid;
ALTER TABLE public.inv_questions ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.inv_questions ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.job_role_changes (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  code text DEFAULT ('JRC-'::text || upper(substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 10))) NOT NULL,
  user_id uuid NOT NULL,
  track text NOT NULL,
  department text,
  from_role text NOT NULL,
  to_role text NOT NULL,
  new_manager uuid,
  direction text NOT NULL,
  reason text NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  requested_by uuid NOT NULL,
  requested_at timestamp with time zone DEFAULT now() NOT NULL,
  decided_by uuid,
  decided_at timestamp with time zone,
  decision_note text DEFAULT ''::text NOT NULL
);
GRANT ALL ON public.job_role_changes TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.job_role_changes TO authenticated;
ALTER TABLE public.job_role_changes ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.job_role_changes ADD COLUMN IF NOT EXISTS code text DEFAULT ('JRC-'::text || upper(substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 10))) NOT NULL;
ALTER TABLE public.job_role_changes ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.job_role_changes ADD COLUMN IF NOT EXISTS track text;
ALTER TABLE public.job_role_changes ADD COLUMN IF NOT EXISTS department text;
ALTER TABLE public.job_role_changes ADD COLUMN IF NOT EXISTS from_role text;
ALTER TABLE public.job_role_changes ADD COLUMN IF NOT EXISTS to_role text;
ALTER TABLE public.job_role_changes ADD COLUMN IF NOT EXISTS new_manager uuid;
ALTER TABLE public.job_role_changes ADD COLUMN IF NOT EXISTS direction text;
ALTER TABLE public.job_role_changes ADD COLUMN IF NOT EXISTS reason text;
ALTER TABLE public.job_role_changes ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending'::text NOT NULL;
ALTER TABLE public.job_role_changes ADD COLUMN IF NOT EXISTS requested_by uuid;
ALTER TABLE public.job_role_changes ADD COLUMN IF NOT EXISTS requested_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.job_role_changes ADD COLUMN IF NOT EXISTS decided_by uuid;
ALTER TABLE public.job_role_changes ADD COLUMN IF NOT EXISTS decided_at timestamp with time zone;
ALTER TABLE public.job_role_changes ADD COLUMN IF NOT EXISTS decision_note text DEFAULT ''::text NOT NULL;
CREATE TABLE IF NOT EXISTS public.jury_evaluations (
  application_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  decision text NOT NULL,
  feasibility numeric NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  innovation numeric NOT NULL,
  juror_id uuid DEFAULT auth.uid() NOT NULL,
  market numeric NOT NULL,
  public_remarks text DEFAULT ''::text NOT NULL,
  remarks text DEFAULT ''::text NOT NULL,
  round integer NOT NULL,
  team numeric NOT NULL
);
GRANT ALL ON public.jury_evaluations TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.jury_evaluations TO authenticated;
ALTER TABLE public.jury_evaluations ADD COLUMN IF NOT EXISTS application_id uuid;
ALTER TABLE public.jury_evaluations ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.jury_evaluations ADD COLUMN IF NOT EXISTS decision text;
ALTER TABLE public.jury_evaluations ADD COLUMN IF NOT EXISTS feasibility numeric;
ALTER TABLE public.jury_evaluations ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.jury_evaluations ADD COLUMN IF NOT EXISTS innovation numeric;
ALTER TABLE public.jury_evaluations ADD COLUMN IF NOT EXISTS juror_id uuid DEFAULT auth.uid() NOT NULL;
ALTER TABLE public.jury_evaluations ADD COLUMN IF NOT EXISTS market numeric;
ALTER TABLE public.jury_evaluations ADD COLUMN IF NOT EXISTS public_remarks text DEFAULT ''::text NOT NULL;
ALTER TABLE public.jury_evaluations ADD COLUMN IF NOT EXISTS remarks text DEFAULT ''::text NOT NULL;
ALTER TABLE public.jury_evaluations ADD COLUMN IF NOT EXISTS round integer;
ALTER TABLE public.jury_evaluations ADD COLUMN IF NOT EXISTS team numeric;
CREATE TABLE IF NOT EXISTS public.jury_tag_categories (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  name text NOT NULL,
  description text,
  eligibility_criteria text,
  required_evidence text,
  active boolean DEFAULT true NOT NULL,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.jury_tag_categories TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.jury_tag_categories TO authenticated;
ALTER TABLE public.jury_tag_categories ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.jury_tag_categories ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.jury_tag_categories ADD COLUMN IF NOT EXISTS description text;
ALTER TABLE public.jury_tag_categories ADD COLUMN IF NOT EXISTS eligibility_criteria text;
ALTER TABLE public.jury_tag_categories ADD COLUMN IF NOT EXISTS required_evidence text;
ALTER TABLE public.jury_tag_categories ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.jury_tag_categories ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.jury_tag_categories ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.jury_tag_categories ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.leave_policies (
  leave_type text NOT NULL,
  label text NOT NULL,
  days_per_year numeric NOT NULL,
  sort_order integer DEFAULT 0 NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.leave_policies TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.leave_policies TO authenticated;
ALTER TABLE public.leave_policies ADD COLUMN IF NOT EXISTS leave_type text;
ALTER TABLE public.leave_policies ADD COLUMN IF NOT EXISTS label text;
ALTER TABLE public.leave_policies ADD COLUMN IF NOT EXISTS days_per_year numeric;
ALTER TABLE public.leave_policies ADD COLUMN IF NOT EXISTS sort_order integer DEFAULT 0 NOT NULL;
ALTER TABLE public.leave_policies ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.letter_gard_access (
  user_id uuid NOT NULL,
  granted_by uuid,
  active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.letter_gard_access TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.letter_gard_access TO authenticated;
ALTER TABLE public.letter_gard_access ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.letter_gard_access ADD COLUMN IF NOT EXISTS granted_by uuid;
ALTER TABLE public.letter_gard_access ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.letter_gard_access ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.letter_gard_activity (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  kind text NOT NULL,
  source_table text NOT NULL,
  source_id uuid NOT NULL,
  actor uuid,
  occurred_at timestamp with time zone DEFAULT now() NOT NULL,
  details jsonb DEFAULT '{}'::jsonb NOT NULL
);
GRANT ALL ON public.letter_gard_activity TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.letter_gard_activity TO authenticated;
ALTER TABLE public.letter_gard_activity ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.letter_gard_activity ADD COLUMN IF NOT EXISTS kind text;
ALTER TABLE public.letter_gard_activity ADD COLUMN IF NOT EXISTS source_table text;
ALTER TABLE public.letter_gard_activity ADD COLUMN IF NOT EXISTS source_id uuid;
ALTER TABLE public.letter_gard_activity ADD COLUMN IF NOT EXISTS actor uuid;
ALTER TABLE public.letter_gard_activity ADD COLUMN IF NOT EXISTS occurred_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.letter_gard_activity ADD COLUMN IF NOT EXISTS details jsonb DEFAULT '{}'::jsonb NOT NULL;
CREATE TABLE IF NOT EXISTS public.letter_gard_categories (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  name text NOT NULL,
  code text DEFAULT ''::text NOT NULL,
  active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  parent_id uuid
);
GRANT ALL ON public.letter_gard_categories TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.letter_gard_categories TO authenticated;
ALTER TABLE public.letter_gard_categories ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.letter_gard_categories ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.letter_gard_categories ADD COLUMN IF NOT EXISTS code text DEFAULT ''::text NOT NULL;
ALTER TABLE public.letter_gard_categories ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.letter_gard_categories ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.letter_gard_categories ADD COLUMN IF NOT EXISTS parent_id uuid;
CREATE TABLE IF NOT EXISTS public.letter_gard_counters (
  year integer NOT NULL,
  serial bigint DEFAULT 0 NOT NULL
);
GRANT ALL ON public.letter_gard_counters TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.letter_gard_counters TO authenticated;
ALTER TABLE public.letter_gard_counters ADD COLUMN IF NOT EXISTS year integer;
ALTER TABLE public.letter_gard_counters ADD COLUMN IF NOT EXISTS serial bigint DEFAULT 0 NOT NULL;
CREATE TABLE IF NOT EXISTS public.letter_gard_events (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  letter_id uuid NOT NULL,
  actor uuid NOT NULL,
  action text NOT NULL,
  note text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.letter_gard_events TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.letter_gard_events TO authenticated;
ALTER TABLE public.letter_gard_events ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.letter_gard_events ADD COLUMN IF NOT EXISTS letter_id uuid;
ALTER TABLE public.letter_gard_events ADD COLUMN IF NOT EXISTS actor uuid;
ALTER TABLE public.letter_gard_events ADD COLUMN IF NOT EXISTS action text;
ALTER TABLE public.letter_gard_events ADD COLUMN IF NOT EXISTS note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.letter_gard_events ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.letter_gard_files (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  letter_id uuid NOT NULL,
  path text NOT NULL,
  file_name text NOT NULL,
  file_type text NOT NULL,
  size_bytes bigint NOT NULL,
  kind text NOT NULL,
  artifact_state text NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.letter_gard_files TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.letter_gard_files TO authenticated;
ALTER TABLE public.letter_gard_files ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.letter_gard_files ADD COLUMN IF NOT EXISTS letter_id uuid;
ALTER TABLE public.letter_gard_files ADD COLUMN IF NOT EXISTS path text;
ALTER TABLE public.letter_gard_files ADD COLUMN IF NOT EXISTS file_name text;
ALTER TABLE public.letter_gard_files ADD COLUMN IF NOT EXISTS file_type text;
ALTER TABLE public.letter_gard_files ADD COLUMN IF NOT EXISTS size_bytes bigint;
ALTER TABLE public.letter_gard_files ADD COLUMN IF NOT EXISTS kind text;
ALTER TABLE public.letter_gard_files ADD COLUMN IF NOT EXISTS artifact_state text;
ALTER TABLE public.letter_gard_files ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.letter_gard_files ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.letter_gard_letters (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  direction text NOT NULL,
  title text NOT NULL,
  category text NOT NULL,
  letter_type text NOT NULL,
  party text NOT NULL,
  department text DEFAULT ''::text NOT NULL,
  issue_date date NOT NULL,
  received_date date,
  external_reference text DEFAULT ''::text NOT NULL,
  content text NOT NULL,
  status text DEFAULT 'draft'::text NOT NULL,
  letter_number text,
  reference_number text,
  created_by uuid NOT NULL,
  approved_by uuid,
  approved_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  note text DEFAULT ''::text NOT NULL,
  dispatch_mode text DEFAULT ''::text NOT NULL,
  dispatched_at timestamp with time zone,
  valid_until date,
  offer_snapshot jsonb,
  signatory_id uuid
);
GRANT ALL ON public.letter_gard_letters TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.letter_gard_letters TO authenticated;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS direction text;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS category text;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS letter_type text;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS party text;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS department text DEFAULT ''::text NOT NULL;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS issue_date date;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS received_date date;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS external_reference text DEFAULT ''::text NOT NULL;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS content text;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS status text DEFAULT 'draft'::text NOT NULL;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS letter_number text;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS reference_number text;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS approved_by uuid;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS approved_at timestamp with time zone;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS dispatch_mode text DEFAULT ''::text NOT NULL;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS dispatched_at timestamp with time zone;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS valid_until date;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS offer_snapshot jsonb;
ALTER TABLE public.letter_gard_letters ADD COLUMN IF NOT EXISTS signatory_id uuid;
CREATE TABLE IF NOT EXISTS public.letter_gard_settings (
  id boolean DEFAULT true NOT NULL,
  org_prefix text DEFAULT 'RILOYD'::text NOT NULL,
  outgoing_code text DEFAULT 'OUT'::text NOT NULL,
  incoming_code text DEFAULT 'IN'::text NOT NULL,
  reference_code text DEFAULT 'REF'::text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.letter_gard_settings TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.letter_gard_settings TO authenticated;
ALTER TABLE public.letter_gard_settings ADD COLUMN IF NOT EXISTS id boolean DEFAULT true NOT NULL;
ALTER TABLE public.letter_gard_settings ADD COLUMN IF NOT EXISTS org_prefix text DEFAULT 'RILOYD'::text NOT NULL;
ALTER TABLE public.letter_gard_settings ADD COLUMN IF NOT EXISTS outgoing_code text DEFAULT 'OUT'::text NOT NULL;
ALTER TABLE public.letter_gard_settings ADD COLUMN IF NOT EXISTS incoming_code text DEFAULT 'IN'::text NOT NULL;
ALTER TABLE public.letter_gard_settings ADD COLUMN IF NOT EXISTS reference_code text DEFAULT 'REF'::text NOT NULL;
ALTER TABLE public.letter_gard_settings ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.letter_gard_signatories (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  name text NOT NULL,
  designation text DEFAULT ''::text NOT NULL,
  signature_data text,
  active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.letter_gard_signatories TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.letter_gard_signatories TO authenticated;
ALTER TABLE public.letter_gard_signatories ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.letter_gard_signatories ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.letter_gard_signatories ADD COLUMN IF NOT EXISTS designation text DEFAULT ''::text NOT NULL;
ALTER TABLE public.letter_gard_signatories ADD COLUMN IF NOT EXISTS signature_data text;
ALTER TABLE public.letter_gard_signatories ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.letter_gard_signatories ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.manpower_candidates (
  client_feedback text DEFAULT ''::text NOT NULL,
  client_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  created_by uuid,
  email text DEFAULT ''::text NOT NULL,
  expected_salary numeric,
  experience_years numeric,
  full_name text NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  internal_note text DEFAULT ''::text NOT NULL,
  interview_at timestamp with time zone,
  location text DEFAULT ''::text NOT NULL,
  phone text DEFAULT ''::text NOT NULL,
  requirement_id uuid NOT NULL,
  resume_path text,
  skills text DEFAULT ''::text NOT NULL,
  stage text DEFAULT 'sourced'::text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.manpower_candidates TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.manpower_candidates TO authenticated;
ALTER TABLE public.manpower_candidates ADD COLUMN IF NOT EXISTS client_feedback text DEFAULT ''::text NOT NULL;
ALTER TABLE public.manpower_candidates ADD COLUMN IF NOT EXISTS client_id uuid;
ALTER TABLE public.manpower_candidates ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.manpower_candidates ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.manpower_candidates ADD COLUMN IF NOT EXISTS email text DEFAULT ''::text NOT NULL;
ALTER TABLE public.manpower_candidates ADD COLUMN IF NOT EXISTS expected_salary numeric;
ALTER TABLE public.manpower_candidates ADD COLUMN IF NOT EXISTS experience_years numeric;
ALTER TABLE public.manpower_candidates ADD COLUMN IF NOT EXISTS full_name text;
ALTER TABLE public.manpower_candidates ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.manpower_candidates ADD COLUMN IF NOT EXISTS internal_note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.manpower_candidates ADD COLUMN IF NOT EXISTS interview_at timestamp with time zone;
ALTER TABLE public.manpower_candidates ADD COLUMN IF NOT EXISTS location text DEFAULT ''::text NOT NULL;
ALTER TABLE public.manpower_candidates ADD COLUMN IF NOT EXISTS phone text DEFAULT ''::text NOT NULL;
ALTER TABLE public.manpower_candidates ADD COLUMN IF NOT EXISTS requirement_id uuid;
ALTER TABLE public.manpower_candidates ADD COLUMN IF NOT EXISTS resume_path text;
ALTER TABLE public.manpower_candidates ADD COLUMN IF NOT EXISTS skills text DEFAULT ''::text NOT NULL;
ALTER TABLE public.manpower_candidates ADD COLUMN IF NOT EXISTS stage text DEFAULT 'sourced'::text NOT NULL;
ALTER TABLE public.manpower_candidates ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.manpower_deployments (
  billing_rate numeric DEFAULT 0 NOT NULL,
  candidate_id uuid,
  client_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  created_by uuid,
  designation text DEFAULT ''::text NOT NULL,
  end_date date,
  esic_applicable boolean DEFAULT true NOT NULL,
  exit_reason text DEFAULT ''::text NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  monthly_salary numeric DEFAULT 0 NOT NULL,
  ot_rate numeric DEFAULT 0 NOT NULL,
  pf_applicable boolean DEFAULT true NOT NULL,
  replaced_by uuid,
  replacement_reason text DEFAULT ''::text NOT NULL,
  requirement_id uuid,
  start_date date NOT NULL,
  status text DEFAULT 'active'::text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  worker_code text DEFAULT ''::text NOT NULL,
  worker_name text NOT NULL,
  worker_phone text DEFAULT ''::text NOT NULL
);
GRANT ALL ON public.manpower_deployments TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.manpower_deployments TO authenticated;
ALTER TABLE public.manpower_deployments ADD COLUMN IF NOT EXISTS billing_rate numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.manpower_deployments ADD COLUMN IF NOT EXISTS candidate_id uuid;
ALTER TABLE public.manpower_deployments ADD COLUMN IF NOT EXISTS client_id uuid;
ALTER TABLE public.manpower_deployments ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.manpower_deployments ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.manpower_deployments ADD COLUMN IF NOT EXISTS designation text DEFAULT ''::text NOT NULL;
ALTER TABLE public.manpower_deployments ADD COLUMN IF NOT EXISTS end_date date;
ALTER TABLE public.manpower_deployments ADD COLUMN IF NOT EXISTS esic_applicable boolean DEFAULT true NOT NULL;
ALTER TABLE public.manpower_deployments ADD COLUMN IF NOT EXISTS exit_reason text DEFAULT ''::text NOT NULL;
ALTER TABLE public.manpower_deployments ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.manpower_deployments ADD COLUMN IF NOT EXISTS monthly_salary numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.manpower_deployments ADD COLUMN IF NOT EXISTS ot_rate numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.manpower_deployments ADD COLUMN IF NOT EXISTS pf_applicable boolean DEFAULT true NOT NULL;
ALTER TABLE public.manpower_deployments ADD COLUMN IF NOT EXISTS replaced_by uuid;
ALTER TABLE public.manpower_deployments ADD COLUMN IF NOT EXISTS replacement_reason text DEFAULT ''::text NOT NULL;
ALTER TABLE public.manpower_deployments ADD COLUMN IF NOT EXISTS requirement_id uuid;
ALTER TABLE public.manpower_deployments ADD COLUMN IF NOT EXISTS start_date date;
ALTER TABLE public.manpower_deployments ADD COLUMN IF NOT EXISTS status text DEFAULT 'active'::text NOT NULL;
ALTER TABLE public.manpower_deployments ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.manpower_deployments ADD COLUMN IF NOT EXISTS worker_code text DEFAULT ''::text NOT NULL;
ALTER TABLE public.manpower_deployments ADD COLUMN IF NOT EXISTS worker_name text;
ALTER TABLE public.manpower_deployments ADD COLUMN IF NOT EXISTS worker_phone text DEFAULT ''::text NOT NULL;
CREATE TABLE IF NOT EXISTS public.manpower_events (
  actor_id uuid,
  client_id uuid NOT NULL,
  estimated boolean DEFAULT true NOT NULL,
  event text NOT NULL,
  happened_at timestamp with time zone DEFAULT now() NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  item_id uuid NOT NULL,
  item_table text NOT NULL,
  requirement_id uuid
);
GRANT ALL ON public.manpower_events TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.manpower_events TO authenticated;
ALTER TABLE public.manpower_events ADD COLUMN IF NOT EXISTS actor_id uuid;
ALTER TABLE public.manpower_events ADD COLUMN IF NOT EXISTS client_id uuid;
ALTER TABLE public.manpower_events ADD COLUMN IF NOT EXISTS estimated boolean DEFAULT true NOT NULL;
ALTER TABLE public.manpower_events ADD COLUMN IF NOT EXISTS event text;
ALTER TABLE public.manpower_events ADD COLUMN IF NOT EXISTS happened_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.manpower_events ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.manpower_events ADD COLUMN IF NOT EXISTS item_id uuid;
ALTER TABLE public.manpower_events ADD COLUMN IF NOT EXISTS item_table text;
ALTER TABLE public.manpower_events ADD COLUMN IF NOT EXISTS requirement_id uuid;
CREATE TABLE IF NOT EXISTS public.manpower_invoices (
  cancel_reason text DEFAULT ''::text NOT NULL,
  client_id uuid NOT NULL,
  client_name text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  created_by uuid,
  gst numeric NOT NULL,
  gst_percent numeric DEFAULT 18 NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  invoice_no text NOT NULL,
  lines jsonb DEFAULT '[]'::jsonb NOT NULL,
  month date NOT NULL,
  paid_at timestamp with time zone,
  paid_by uuid,
  paid_reference text DEFAULT ''::text NOT NULL,
  service_fee numeric NOT NULL,
  service_fee_percent numeric NOT NULL,
  status text DEFAULT 'issued'::text NOT NULL,
  subtotal numeric NOT NULL,
  total numeric NOT NULL
);
GRANT ALL ON public.manpower_invoices TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.manpower_invoices TO authenticated;
ALTER TABLE public.manpower_invoices ADD COLUMN IF NOT EXISTS cancel_reason text DEFAULT ''::text NOT NULL;
ALTER TABLE public.manpower_invoices ADD COLUMN IF NOT EXISTS client_id uuid;
ALTER TABLE public.manpower_invoices ADD COLUMN IF NOT EXISTS client_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.manpower_invoices ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.manpower_invoices ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.manpower_invoices ADD COLUMN IF NOT EXISTS gst numeric;
ALTER TABLE public.manpower_invoices ADD COLUMN IF NOT EXISTS gst_percent numeric DEFAULT 18 NOT NULL;
ALTER TABLE public.manpower_invoices ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.manpower_invoices ADD COLUMN IF NOT EXISTS invoice_no text;
ALTER TABLE public.manpower_invoices ADD COLUMN IF NOT EXISTS lines jsonb DEFAULT '[]'::jsonb NOT NULL;
ALTER TABLE public.manpower_invoices ADD COLUMN IF NOT EXISTS month date;
ALTER TABLE public.manpower_invoices ADD COLUMN IF NOT EXISTS paid_at timestamp with time zone;
ALTER TABLE public.manpower_invoices ADD COLUMN IF NOT EXISTS paid_by uuid;
ALTER TABLE public.manpower_invoices ADD COLUMN IF NOT EXISTS paid_reference text DEFAULT ''::text NOT NULL;
ALTER TABLE public.manpower_invoices ADD COLUMN IF NOT EXISTS service_fee numeric;
ALTER TABLE public.manpower_invoices ADD COLUMN IF NOT EXISTS service_fee_percent numeric;
ALTER TABLE public.manpower_invoices ADD COLUMN IF NOT EXISTS status text DEFAULT 'issued'::text NOT NULL;
ALTER TABLE public.manpower_invoices ADD COLUMN IF NOT EXISTS subtotal numeric;
ALTER TABLE public.manpower_invoices ADD COLUMN IF NOT EXISTS total numeric;
CREATE TABLE IF NOT EXISTS public.manpower_requirements (
  budget text DEFAULT ''::text NOT NULL,
  client_id uuid NOT NULL,
  contract_type text DEFAULT 'contract'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  description text DEFAULT ''::text NOT NULL,
  experience text DEFAULT ''::text NOT NULL,
  filled integer DEFAULT 0 NOT NULL,
  headcount integer DEFAULT 0 NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  location text DEFAULT ''::text NOT NULL,
  needed_by date,
  priority text DEFAULT 'normal'::text NOT NULL,
  role_title text NOT NULL,
  shift text DEFAULT ''::text NOT NULL,
  status text DEFAULT 'open'::text NOT NULL,
  update_note text DEFAULT ''::text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.manpower_requirements TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.manpower_requirements TO authenticated;
ALTER TABLE public.manpower_requirements ADD COLUMN IF NOT EXISTS budget text DEFAULT ''::text NOT NULL;
ALTER TABLE public.manpower_requirements ADD COLUMN IF NOT EXISTS client_id uuid;
ALTER TABLE public.manpower_requirements ADD COLUMN IF NOT EXISTS contract_type text DEFAULT 'contract'::text NOT NULL;
ALTER TABLE public.manpower_requirements ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.manpower_requirements ADD COLUMN IF NOT EXISTS description text DEFAULT ''::text NOT NULL;
ALTER TABLE public.manpower_requirements ADD COLUMN IF NOT EXISTS experience text DEFAULT ''::text NOT NULL;
ALTER TABLE public.manpower_requirements ADD COLUMN IF NOT EXISTS filled integer DEFAULT 0 NOT NULL;
ALTER TABLE public.manpower_requirements ADD COLUMN IF NOT EXISTS headcount integer DEFAULT 0 NOT NULL;
ALTER TABLE public.manpower_requirements ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.manpower_requirements ADD COLUMN IF NOT EXISTS location text DEFAULT ''::text NOT NULL;
ALTER TABLE public.manpower_requirements ADD COLUMN IF NOT EXISTS needed_by date;
ALTER TABLE public.manpower_requirements ADD COLUMN IF NOT EXISTS priority text DEFAULT 'normal'::text NOT NULL;
ALTER TABLE public.manpower_requirements ADD COLUMN IF NOT EXISTS role_title text;
ALTER TABLE public.manpower_requirements ADD COLUMN IF NOT EXISTS shift text DEFAULT ''::text NOT NULL;
ALTER TABLE public.manpower_requirements ADD COLUMN IF NOT EXISTS status text DEFAULT 'open'::text NOT NULL;
ALTER TABLE public.manpower_requirements ADD COLUMN IF NOT EXISTS update_note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.manpower_requirements ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.manpower_timesheets (
  approved_at timestamp with time zone,
  client_id uuid NOT NULL,
  client_note text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  created_by uuid,
  deployment_id uuid NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  month date NOT NULL,
  ot_hours numeric DEFAULT 0 NOT NULL,
  present_days numeric NOT NULL,
  status text DEFAULT 'submitted'::text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  working_days numeric NOT NULL
);
GRANT ALL ON public.manpower_timesheets TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.manpower_timesheets TO authenticated;
ALTER TABLE public.manpower_timesheets ADD COLUMN IF NOT EXISTS approved_at timestamp with time zone;
ALTER TABLE public.manpower_timesheets ADD COLUMN IF NOT EXISTS client_id uuid;
ALTER TABLE public.manpower_timesheets ADD COLUMN IF NOT EXISTS client_note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.manpower_timesheets ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.manpower_timesheets ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.manpower_timesheets ADD COLUMN IF NOT EXISTS deployment_id uuid;
ALTER TABLE public.manpower_timesheets ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.manpower_timesheets ADD COLUMN IF NOT EXISTS month date;
ALTER TABLE public.manpower_timesheets ADD COLUMN IF NOT EXISTS ot_hours numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.manpower_timesheets ADD COLUMN IF NOT EXISTS present_days numeric;
ALTER TABLE public.manpower_timesheets ADD COLUMN IF NOT EXISTS status text DEFAULT 'submitted'::text NOT NULL;
ALTER TABLE public.manpower_timesheets ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.manpower_timesheets ADD COLUMN IF NOT EXISTS working_days numeric;
CREATE TABLE IF NOT EXISTS public.meeting_attendees (
  meeting_id uuid NOT NULL,
  user_id uuid NOT NULL,
  response text DEFAULT 'pending'::text NOT NULL
);
GRANT ALL ON public.meeting_attendees TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.meeting_attendees TO authenticated;
ALTER TABLE public.meeting_attendees ADD COLUMN IF NOT EXISTS meeting_id uuid;
ALTER TABLE public.meeting_attendees ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.meeting_attendees ADD COLUMN IF NOT EXISTS response text DEFAULT 'pending'::text NOT NULL;
CREATE TABLE IF NOT EXISTS public.meetings (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  organizer_id uuid NOT NULL,
  title text NOT NULL,
  agenda text DEFAULT ''::text NOT NULL,
  starts_at timestamp with time zone NOT NULL,
  duration_min integer DEFAULT 30 NOT NULL,
  location text DEFAULT ''::text NOT NULL,
  status text DEFAULT 'scheduled'::text NOT NULL,
  minutes text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.meetings TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.meetings TO authenticated;
ALTER TABLE public.meetings ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.meetings ADD COLUMN IF NOT EXISTS organizer_id uuid;
ALTER TABLE public.meetings ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.meetings ADD COLUMN IF NOT EXISTS agenda text DEFAULT ''::text NOT NULL;
ALTER TABLE public.meetings ADD COLUMN IF NOT EXISTS starts_at timestamp with time zone;
ALTER TABLE public.meetings ADD COLUMN IF NOT EXISTS duration_min integer DEFAULT 30 NOT NULL;
ALTER TABLE public.meetings ADD COLUMN IF NOT EXISTS location text DEFAULT ''::text NOT NULL;
ALTER TABLE public.meetings ADD COLUMN IF NOT EXISTS status text DEFAULT 'scheduled'::text NOT NULL;
ALTER TABLE public.meetings ADD COLUMN IF NOT EXISTS minutes text DEFAULT ''::text NOT NULL;
ALTER TABLE public.meetings ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.meetings ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.mentor_access (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  mentorship_id uuid NOT NULL,
  module text NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  note text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  decided_at timestamp with time zone
);
GRANT ALL ON public.mentor_access TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mentor_access TO authenticated;
ALTER TABLE public.mentor_access ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.mentor_access ADD COLUMN IF NOT EXISTS mentorship_id uuid;
ALTER TABLE public.mentor_access ADD COLUMN IF NOT EXISTS module text;
ALTER TABLE public.mentor_access ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending'::text NOT NULL;
ALTER TABLE public.mentor_access ADD COLUMN IF NOT EXISTS note text;
ALTER TABLE public.mentor_access ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.mentor_access ADD COLUMN IF NOT EXISTS decided_at timestamp with time zone;
CREATE TABLE IF NOT EXISTS public.mentor_access_log (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  access_id uuid NOT NULL,
  mentorship_id uuid NOT NULL,
  module text NOT NULL,
  old_status text,
  new_status text NOT NULL,
  actor uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.mentor_access_log TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mentor_access_log TO authenticated;
ALTER TABLE public.mentor_access_log ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.mentor_access_log ADD COLUMN IF NOT EXISTS access_id uuid;
ALTER TABLE public.mentor_access_log ADD COLUMN IF NOT EXISTS mentorship_id uuid;
ALTER TABLE public.mentor_access_log ADD COLUMN IF NOT EXISTS module text;
ALTER TABLE public.mentor_access_log ADD COLUMN IF NOT EXISTS old_status text;
ALTER TABLE public.mentor_access_log ADD COLUMN IF NOT EXISTS new_status text;
ALTER TABLE public.mentor_access_log ADD COLUMN IF NOT EXISTS actor uuid;
ALTER TABLE public.mentor_access_log ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.mentor_profiles (
  user_id uuid NOT NULL,
  full_name text NOT NULL,
  headline text,
  bio text,
  photo_url text,
  linkedin_url text,
  expertise text[] DEFAULT '{}'::text[] NOT NULL,
  experience_years integer,
  city text,
  session_fee numeric DEFAULT 0 NOT NULL,
  monthly_fee numeric DEFAULT 0 NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  rm_user_id uuid,
  commission_pct numeric DEFAULT 20 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.mentor_profiles TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mentor_profiles TO authenticated;
ALTER TABLE public.mentor_profiles ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.mentor_profiles ADD COLUMN IF NOT EXISTS full_name text;
ALTER TABLE public.mentor_profiles ADD COLUMN IF NOT EXISTS headline text;
ALTER TABLE public.mentor_profiles ADD COLUMN IF NOT EXISTS bio text;
ALTER TABLE public.mentor_profiles ADD COLUMN IF NOT EXISTS photo_url text;
ALTER TABLE public.mentor_profiles ADD COLUMN IF NOT EXISTS linkedin_url text;
ALTER TABLE public.mentor_profiles ADD COLUMN IF NOT EXISTS expertise text[] DEFAULT '{}'::text[] NOT NULL;
ALTER TABLE public.mentor_profiles ADD COLUMN IF NOT EXISTS experience_years integer;
ALTER TABLE public.mentor_profiles ADD COLUMN IF NOT EXISTS city text;
ALTER TABLE public.mentor_profiles ADD COLUMN IF NOT EXISTS session_fee numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.mentor_profiles ADD COLUMN IF NOT EXISTS monthly_fee numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.mentor_profiles ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending'::text NOT NULL;
ALTER TABLE public.mentor_profiles ADD COLUMN IF NOT EXISTS rm_user_id uuid;
ALTER TABLE public.mentor_profiles ADD COLUMN IF NOT EXISTS commission_pct numeric DEFAULT 20 NOT NULL;
ALTER TABLE public.mentor_profiles ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.mentor_profiles ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.mentor_sessions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  mentorship_id uuid NOT NULL,
  starts_at timestamp with time zone NOT NULL,
  topic text NOT NULL,
  meeting_link text,
  status text DEFAULT 'scheduled'::text NOT NULL,
  rating integer,
  feedback text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  feedback_submitted_at timestamp with time zone,
  action_plan text
);
GRANT ALL ON public.mentor_sessions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mentor_sessions TO authenticated;
ALTER TABLE public.mentor_sessions ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.mentor_sessions ADD COLUMN IF NOT EXISTS mentorship_id uuid;
ALTER TABLE public.mentor_sessions ADD COLUMN IF NOT EXISTS starts_at timestamp with time zone;
ALTER TABLE public.mentor_sessions ADD COLUMN IF NOT EXISTS topic text;
ALTER TABLE public.mentor_sessions ADD COLUMN IF NOT EXISTS meeting_link text;
ALTER TABLE public.mentor_sessions ADD COLUMN IF NOT EXISTS status text DEFAULT 'scheduled'::text NOT NULL;
ALTER TABLE public.mentor_sessions ADD COLUMN IF NOT EXISTS rating integer;
ALTER TABLE public.mentor_sessions ADD COLUMN IF NOT EXISTS feedback text;
ALTER TABLE public.mentor_sessions ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.mentor_sessions ADD COLUMN IF NOT EXISTS feedback_submitted_at timestamp with time zone;
ALTER TABLE public.mentor_sessions ADD COLUMN IF NOT EXISTS action_plan text;
CREATE TABLE IF NOT EXISTS public.mentor_tasks (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  mentorship_id uuid NOT NULL,
  title text NOT NULL,
  due_date date,
  done boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.mentor_tasks TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mentor_tasks TO authenticated;
ALTER TABLE public.mentor_tasks ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.mentor_tasks ADD COLUMN IF NOT EXISTS mentorship_id uuid;
ALTER TABLE public.mentor_tasks ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.mentor_tasks ADD COLUMN IF NOT EXISTS due_date date;
ALTER TABLE public.mentor_tasks ADD COLUMN IF NOT EXISTS done boolean DEFAULT false NOT NULL;
ALTER TABLE public.mentor_tasks ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.mentor_transactions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  mentor_id uuid NOT NULL,
  mentorship_id uuid,
  kind text DEFAULT 'fee'::text NOT NULL,
  gross numeric DEFAULT 0 NOT NULL,
  platform_fee numeric DEFAULT 0 NOT NULL,
  net numeric DEFAULT 0 NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  reference text,
  note text,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.mentor_transactions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mentor_transactions TO authenticated;
ALTER TABLE public.mentor_transactions ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.mentor_transactions ADD COLUMN IF NOT EXISTS mentor_id uuid;
ALTER TABLE public.mentor_transactions ADD COLUMN IF NOT EXISTS mentorship_id uuid;
ALTER TABLE public.mentor_transactions ADD COLUMN IF NOT EXISTS kind text DEFAULT 'fee'::text NOT NULL;
ALTER TABLE public.mentor_transactions ADD COLUMN IF NOT EXISTS gross numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.mentor_transactions ADD COLUMN IF NOT EXISTS platform_fee numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.mentor_transactions ADD COLUMN IF NOT EXISTS net numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.mentor_transactions ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending'::text NOT NULL;
ALTER TABLE public.mentor_transactions ADD COLUMN IF NOT EXISTS reference text;
ALTER TABLE public.mentor_transactions ADD COLUMN IF NOT EXISTS note text;
ALTER TABLE public.mentor_transactions ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.mentorships (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  mentor_id uuid NOT NULL,
  client_id uuid NOT NULL,
  requested_by text DEFAULT 'startup'::text NOT NULL,
  plan text DEFAULT 'session'::text NOT NULL,
  message text,
  status text DEFAULT 'requested'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.mentorships TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mentorships TO authenticated;
ALTER TABLE public.mentorships ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.mentorships ADD COLUMN IF NOT EXISTS mentor_id uuid;
ALTER TABLE public.mentorships ADD COLUMN IF NOT EXISTS client_id uuid;
ALTER TABLE public.mentorships ADD COLUMN IF NOT EXISTS requested_by text DEFAULT 'startup'::text NOT NULL;
ALTER TABLE public.mentorships ADD COLUMN IF NOT EXISTS plan text DEFAULT 'session'::text NOT NULL;
ALTER TABLE public.mentorships ADD COLUMN IF NOT EXISTS message text;
ALTER TABLE public.mentorships ADD COLUMN IF NOT EXISTS status text DEFAULT 'requested'::text NOT NULL;
ALTER TABLE public.mentorships ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.mentorships ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.mkt_account_metrics (
  platform text NOT NULL,
  day date NOT NULL,
  followers integer DEFAULT 0 NOT NULL,
  fetched_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.mkt_account_metrics TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mkt_account_metrics TO authenticated;
ALTER TABLE public.mkt_account_metrics ADD COLUMN IF NOT EXISTS platform text;
ALTER TABLE public.mkt_account_metrics ADD COLUMN IF NOT EXISTS day date;
ALTER TABLE public.mkt_account_metrics ADD COLUMN IF NOT EXISTS followers integer DEFAULT 0 NOT NULL;
ALTER TABLE public.mkt_account_metrics ADD COLUMN IF NOT EXISTS fetched_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.mkt_accounts (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  platform text NOT NULL,
  handle text DEFAULT ''::text NOT NULL,
  url text DEFAULT ''::text NOT NULL,
  followers integer DEFAULT 0 NOT NULL,
  active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.mkt_accounts TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mkt_accounts TO authenticated;
ALTER TABLE public.mkt_accounts ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.mkt_accounts ADD COLUMN IF NOT EXISTS platform text;
ALTER TABLE public.mkt_accounts ADD COLUMN IF NOT EXISTS handle text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_accounts ADD COLUMN IF NOT EXISTS url text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_accounts ADD COLUMN IF NOT EXISTS followers integer DEFAULT 0 NOT NULL;
ALTER TABLE public.mkt_accounts ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.mkt_accounts ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.mkt_campaigns (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  code text NOT NULL,
  name text NOT NULL,
  platform text DEFAULT 'facebook'::text NOT NULL,
  objective text DEFAULT 'leads'::text NOT NULL,
  budget numeric DEFAULT 0 NOT NULL,
  spend numeric DEFAULT 0 NOT NULL,
  target_leads integer DEFAULT 0 NOT NULL,
  start_date date,
  end_date date,
  status text DEFAULT 'planned'::text NOT NULL,
  lead_source text DEFAULT 'meta_ads'::text NOT NULL,
  match_text text DEFAULT ''::text NOT NULL,
  notes text DEFAULT ''::text NOT NULL,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.mkt_campaigns TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mkt_campaigns TO authenticated;
ALTER TABLE public.mkt_campaigns ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.mkt_campaigns ADD COLUMN IF NOT EXISTS code text;
ALTER TABLE public.mkt_campaigns ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.mkt_campaigns ADD COLUMN IF NOT EXISTS platform text DEFAULT 'facebook'::text NOT NULL;
ALTER TABLE public.mkt_campaigns ADD COLUMN IF NOT EXISTS objective text DEFAULT 'leads'::text NOT NULL;
ALTER TABLE public.mkt_campaigns ADD COLUMN IF NOT EXISTS budget numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.mkt_campaigns ADD COLUMN IF NOT EXISTS spend numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.mkt_campaigns ADD COLUMN IF NOT EXISTS target_leads integer DEFAULT 0 NOT NULL;
ALTER TABLE public.mkt_campaigns ADD COLUMN IF NOT EXISTS start_date date;
ALTER TABLE public.mkt_campaigns ADD COLUMN IF NOT EXISTS end_date date;
ALTER TABLE public.mkt_campaigns ADD COLUMN IF NOT EXISTS status text DEFAULT 'planned'::text NOT NULL;
ALTER TABLE public.mkt_campaigns ADD COLUMN IF NOT EXISTS lead_source text DEFAULT 'meta_ads'::text NOT NULL;
ALTER TABLE public.mkt_campaigns ADD COLUMN IF NOT EXISTS match_text text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_campaigns ADD COLUMN IF NOT EXISTS notes text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_campaigns ADD COLUMN IF NOT EXISTS created_by uuid DEFAULT auth.uid();
ALTER TABLE public.mkt_campaigns ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.mkt_campaigns ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.mkt_competitor_posts (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  competitor_id uuid NOT NULL,
  platform text DEFAULT 'instagram'::text NOT NULL,
  url text DEFAULT ''::text NOT NULL,
  posted_on date,
  kind text DEFAULT 'organic'::text NOT NULL,
  ad_running boolean DEFAULT false NOT NULL,
  hook text DEFAULT ''::text NOT NULL,
  summary text DEFAULT ''::text NOT NULL,
  likes integer DEFAULT 0 NOT NULL,
  comments integer DEFAULT 0 NOT NULL,
  shares integer DEFAULT 0 NOT NULL,
  views integer DEFAULT 0 NOT NULL,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.mkt_competitor_posts TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mkt_competitor_posts TO authenticated;
ALTER TABLE public.mkt_competitor_posts ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.mkt_competitor_posts ADD COLUMN IF NOT EXISTS competitor_id uuid;
ALTER TABLE public.mkt_competitor_posts ADD COLUMN IF NOT EXISTS platform text DEFAULT 'instagram'::text NOT NULL;
ALTER TABLE public.mkt_competitor_posts ADD COLUMN IF NOT EXISTS url text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_competitor_posts ADD COLUMN IF NOT EXISTS posted_on date;
ALTER TABLE public.mkt_competitor_posts ADD COLUMN IF NOT EXISTS kind text DEFAULT 'organic'::text NOT NULL;
ALTER TABLE public.mkt_competitor_posts ADD COLUMN IF NOT EXISTS ad_running boolean DEFAULT false NOT NULL;
ALTER TABLE public.mkt_competitor_posts ADD COLUMN IF NOT EXISTS hook text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_competitor_posts ADD COLUMN IF NOT EXISTS summary text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_competitor_posts ADD COLUMN IF NOT EXISTS likes integer DEFAULT 0 NOT NULL;
ALTER TABLE public.mkt_competitor_posts ADD COLUMN IF NOT EXISTS comments integer DEFAULT 0 NOT NULL;
ALTER TABLE public.mkt_competitor_posts ADD COLUMN IF NOT EXISTS shares integer DEFAULT 0 NOT NULL;
ALTER TABLE public.mkt_competitor_posts ADD COLUMN IF NOT EXISTS views integer DEFAULT 0 NOT NULL;
ALTER TABLE public.mkt_competitor_posts ADD COLUMN IF NOT EXISTS created_by uuid DEFAULT auth.uid();
ALTER TABLE public.mkt_competitor_posts ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.mkt_competitors (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  name text NOT NULL,
  website text DEFAULT ''::text NOT NULL,
  handles jsonb DEFAULT '{}'::jsonb NOT NULL,
  strengths text DEFAULT ''::text NOT NULL,
  notes text DEFAULT ''::text NOT NULL,
  active boolean DEFAULT true NOT NULL,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.mkt_competitors TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mkt_competitors TO authenticated;
ALTER TABLE public.mkt_competitors ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.mkt_competitors ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.mkt_competitors ADD COLUMN IF NOT EXISTS website text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_competitors ADD COLUMN IF NOT EXISTS handles jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.mkt_competitors ADD COLUMN IF NOT EXISTS strengths text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_competitors ADD COLUMN IF NOT EXISTS notes text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_competitors ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.mkt_competitors ADD COLUMN IF NOT EXISTS created_by uuid DEFAULT auth.uid();
ALTER TABLE public.mkt_competitors ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.mkt_contact_referrals (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  submitted_by uuid NOT NULL,
  batch_id uuid NOT NULL,
  contact_name text DEFAULT ''::text NOT NULL,
  phone text NOT NULL,
  referral_code text DEFAULT ''::text NOT NULL,
  referral_path text DEFAULT '/'::text NOT NULL,
  source text DEFAULT 'mobile_app_referral'::text NOT NULL,
  sharing_consent boolean NOT NULL,
  recipient_permission boolean NOT NULL,
  consent_version text NOT NULL,
  consented_at timestamp with time zone DEFAULT now() NOT NULL,
  status text DEFAULT 'new'::text NOT NULL,
  team_note text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.mkt_contact_referrals TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mkt_contact_referrals TO authenticated;
ALTER TABLE public.mkt_contact_referrals ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.mkt_contact_referrals ADD COLUMN IF NOT EXISTS submitted_by uuid;
ALTER TABLE public.mkt_contact_referrals ADD COLUMN IF NOT EXISTS batch_id uuid;
ALTER TABLE public.mkt_contact_referrals ADD COLUMN IF NOT EXISTS contact_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_contact_referrals ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE public.mkt_contact_referrals ADD COLUMN IF NOT EXISTS referral_code text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_contact_referrals ADD COLUMN IF NOT EXISTS referral_path text DEFAULT '/'::text NOT NULL;
ALTER TABLE public.mkt_contact_referrals ADD COLUMN IF NOT EXISTS source text DEFAULT 'mobile_app_referral'::text NOT NULL;
ALTER TABLE public.mkt_contact_referrals ADD COLUMN IF NOT EXISTS sharing_consent boolean;
ALTER TABLE public.mkt_contact_referrals ADD COLUMN IF NOT EXISTS recipient_permission boolean;
ALTER TABLE public.mkt_contact_referrals ADD COLUMN IF NOT EXISTS consent_version text;
ALTER TABLE public.mkt_contact_referrals ADD COLUMN IF NOT EXISTS consented_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.mkt_contact_referrals ADD COLUMN IF NOT EXISTS status text DEFAULT 'new'::text NOT NULL;
ALTER TABLE public.mkt_contact_referrals ADD COLUMN IF NOT EXISTS team_note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_contact_referrals ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.mkt_contact_referrals ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.mkt_content_slots (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  slot_date date NOT NULL,
  slot_time time without time zone,
  category text DEFAULT 'post'::text NOT NULL,
  title text DEFAULT ''::text NOT NULL,
  platforms text[] DEFAULT '{}'::text[] NOT NULL,
  assigned_to uuid,
  notes text DEFAULT ''::text NOT NULL,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.mkt_content_slots TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mkt_content_slots TO authenticated;
ALTER TABLE public.mkt_content_slots ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.mkt_content_slots ADD COLUMN IF NOT EXISTS slot_date date;
ALTER TABLE public.mkt_content_slots ADD COLUMN IF NOT EXISTS slot_time time without time zone;
ALTER TABLE public.mkt_content_slots ADD COLUMN IF NOT EXISTS category text DEFAULT 'post'::text NOT NULL;
ALTER TABLE public.mkt_content_slots ADD COLUMN IF NOT EXISTS title text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_content_slots ADD COLUMN IF NOT EXISTS platforms text[] DEFAULT '{}'::text[] NOT NULL;
ALTER TABLE public.mkt_content_slots ADD COLUMN IF NOT EXISTS assigned_to uuid;
ALTER TABLE public.mkt_content_slots ADD COLUMN IF NOT EXISTS notes text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_content_slots ADD COLUMN IF NOT EXISTS created_by uuid DEFAULT auth.uid();
ALTER TABLE public.mkt_content_slots ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.mkt_content_slots ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.mkt_field_assets (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  title text NOT NULL,
  programme text DEFAULT ''::text NOT NULL,
  link_path text DEFAULT '/education-support'::text NOT NULL,
  storage_path text NOT NULL,
  active boolean DEFAULT true NOT NULL,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.mkt_field_assets TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mkt_field_assets TO authenticated;
ALTER TABLE public.mkt_field_assets ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.mkt_field_assets ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.mkt_field_assets ADD COLUMN IF NOT EXISTS programme text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_field_assets ADD COLUMN IF NOT EXISTS link_path text DEFAULT '/education-support'::text NOT NULL;
ALTER TABLE public.mkt_field_assets ADD COLUMN IF NOT EXISTS storage_path text;
ALTER TABLE public.mkt_field_assets ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.mkt_field_assets ADD COLUMN IF NOT EXISTS created_by uuid DEFAULT auth.uid();
ALTER TABLE public.mkt_field_assets ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.mkt_inbox (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  platform text DEFAULT 'instagram'::text NOT NULL,
  kind text DEFAULT 'comment'::text NOT NULL,
  from_name text DEFAULT ''::text NOT NULL,
  handle text DEFAULT ''::text NOT NULL,
  message text DEFAULT ''::text NOT NULL,
  url text DEFAULT ''::text NOT NULL,
  received_at timestamp with time zone DEFAULT now() NOT NULL,
  status text DEFAULT 'open'::text NOT NULL,
  reply text DEFAULT ''::text NOT NULL,
  replied_by uuid,
  replied_at timestamp with time zone,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  source text DEFAULT 'manual'::text NOT NULL,
  external_id text,
  external_parent text DEFAULT ''::text NOT NULL,
  reply_sent_at timestamp with time zone,
  reply_error text DEFAULT ''::text NOT NULL
);
GRANT ALL ON public.mkt_inbox TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mkt_inbox TO authenticated;
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS platform text DEFAULT 'instagram'::text NOT NULL;
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS kind text DEFAULT 'comment'::text NOT NULL;
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS from_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS handle text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS message text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS url text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS received_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS status text DEFAULT 'open'::text NOT NULL;
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS reply text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS replied_by uuid;
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS replied_at timestamp with time zone;
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS created_by uuid DEFAULT auth.uid();
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS source text DEFAULT 'manual'::text NOT NULL;
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS external_id text;
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS external_parent text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS reply_sent_at timestamp with time zone;
ALTER TABLE public.mkt_inbox ADD COLUMN IF NOT EXISTS reply_error text DEFAULT ''::text NOT NULL;
CREATE TABLE IF NOT EXISTS public.mkt_month_plans (
  month date NOT NULL,
  theme text DEFAULT ''::text NOT NULL,
  weekly_goals text[] DEFAULT '{}'::text[] NOT NULL,
  notes text DEFAULT ''::text NOT NULL,
  locked boolean DEFAULT false NOT NULL,
  locked_by uuid,
  locked_at timestamp with time zone,
  updated_by uuid DEFAULT auth.uid(),
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.mkt_month_plans TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mkt_month_plans TO authenticated;
ALTER TABLE public.mkt_month_plans ADD COLUMN IF NOT EXISTS month date;
ALTER TABLE public.mkt_month_plans ADD COLUMN IF NOT EXISTS theme text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_month_plans ADD COLUMN IF NOT EXISTS weekly_goals text[] DEFAULT '{}'::text[] NOT NULL;
ALTER TABLE public.mkt_month_plans ADD COLUMN IF NOT EXISTS notes text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_month_plans ADD COLUMN IF NOT EXISTS locked boolean DEFAULT false NOT NULL;
ALTER TABLE public.mkt_month_plans ADD COLUMN IF NOT EXISTS locked_by uuid;
ALTER TABLE public.mkt_month_plans ADD COLUMN IF NOT EXISTS locked_at timestamp with time zone;
ALTER TABLE public.mkt_month_plans ADD COLUMN IF NOT EXISTS updated_by uuid DEFAULT auth.uid();
ALTER TABLE public.mkt_month_plans ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.mkt_post_audit_logs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  post_id uuid NOT NULL,
  actor_id uuid,
  action text NOT NULL,
  from_status text,
  to_status text,
  note text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.mkt_post_audit_logs TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mkt_post_audit_logs TO authenticated;
ALTER TABLE public.mkt_post_audit_logs ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.mkt_post_audit_logs ADD COLUMN IF NOT EXISTS post_id uuid;
ALTER TABLE public.mkt_post_audit_logs ADD COLUMN IF NOT EXISTS actor_id uuid;
ALTER TABLE public.mkt_post_audit_logs ADD COLUMN IF NOT EXISTS action text;
ALTER TABLE public.mkt_post_audit_logs ADD COLUMN IF NOT EXISTS from_status text;
ALTER TABLE public.mkt_post_audit_logs ADD COLUMN IF NOT EXISTS to_status text;
ALTER TABLE public.mkt_post_audit_logs ADD COLUMN IF NOT EXISTS note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_post_audit_logs ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.mkt_post_metrics (
  post_id uuid NOT NULL,
  platform text NOT NULL,
  external_id text DEFAULT ''::text NOT NULL,
  likes integer DEFAULT 0 NOT NULL,
  comments integer DEFAULT 0 NOT NULL,
  shares integer DEFAULT 0 NOT NULL,
  saves integer DEFAULT 0 NOT NULL,
  reach integer DEFAULT 0 NOT NULL,
  impressions integer DEFAULT 0 NOT NULL,
  clicks integer DEFAULT 0 NOT NULL,
  video_views integer DEFAULT 0 NOT NULL,
  error text DEFAULT ''::text NOT NULL,
  fetched_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.mkt_post_metrics TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mkt_post_metrics TO authenticated;
ALTER TABLE public.mkt_post_metrics ADD COLUMN IF NOT EXISTS post_id uuid;
ALTER TABLE public.mkt_post_metrics ADD COLUMN IF NOT EXISTS platform text;
ALTER TABLE public.mkt_post_metrics ADD COLUMN IF NOT EXISTS external_id text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_post_metrics ADD COLUMN IF NOT EXISTS likes integer DEFAULT 0 NOT NULL;
ALTER TABLE public.mkt_post_metrics ADD COLUMN IF NOT EXISTS comments integer DEFAULT 0 NOT NULL;
ALTER TABLE public.mkt_post_metrics ADD COLUMN IF NOT EXISTS shares integer DEFAULT 0 NOT NULL;
ALTER TABLE public.mkt_post_metrics ADD COLUMN IF NOT EXISTS saves integer DEFAULT 0 NOT NULL;
ALTER TABLE public.mkt_post_metrics ADD COLUMN IF NOT EXISTS reach integer DEFAULT 0 NOT NULL;
ALTER TABLE public.mkt_post_metrics ADD COLUMN IF NOT EXISTS impressions integer DEFAULT 0 NOT NULL;
ALTER TABLE public.mkt_post_metrics ADD COLUMN IF NOT EXISTS clicks integer DEFAULT 0 NOT NULL;
ALTER TABLE public.mkt_post_metrics ADD COLUMN IF NOT EXISTS video_views integer DEFAULT 0 NOT NULL;
ALTER TABLE public.mkt_post_metrics ADD COLUMN IF NOT EXISTS error text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_post_metrics ADD COLUMN IF NOT EXISTS fetched_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.mkt_poster_downloads (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  asset_id uuid NOT NULL,
  user_id uuid DEFAULT auth.uid() NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.mkt_poster_downloads TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mkt_poster_downloads TO authenticated;
ALTER TABLE public.mkt_poster_downloads ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.mkt_poster_downloads ADD COLUMN IF NOT EXISTS asset_id uuid;
ALTER TABLE public.mkt_poster_downloads ADD COLUMN IF NOT EXISTS user_id uuid DEFAULT auth.uid() NOT NULL;
ALTER TABLE public.mkt_poster_downloads ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.mkt_posts (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  code text NOT NULL,
  title text NOT NULL,
  caption text DEFAULT ''::text NOT NULL,
  hashtags text DEFAULT ''::text NOT NULL,
  variants jsonb DEFAULT '{}'::jsonb NOT NULL,
  platforms text[] DEFAULT '{}'::text[] NOT NULL,
  media_type text DEFAULT 'image'::text NOT NULL,
  media_paths text[] DEFAULT '{}'::text[] NOT NULL,
  slot_id uuid,
  scheduled_at timestamp with time zone,
  status text DEFAULT 'draft'::text NOT NULL,
  author_id uuid DEFAULT auth.uid() NOT NULL,
  submitted_at timestamp with time zone,
  reviewed_by uuid,
  reviewed_at timestamp with time zone,
  review_note text DEFAULT ''::text NOT NULL,
  published_at timestamp with time zone,
  published_by uuid,
  publish_links jsonb DEFAULT '{}'::jsonb NOT NULL,
  override_note text DEFAULT ''::text NOT NULL,
  idea_source uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  auto_publish boolean DEFAULT true NOT NULL,
  publish_state jsonb DEFAULT '{}'::jsonb NOT NULL,
  publish_attempts integer DEFAULT 0 NOT NULL,
  publish_error text DEFAULT ''::text NOT NULL,
  publish_claimed_at timestamp with time zone
);
GRANT ALL ON public.mkt_posts TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mkt_posts TO authenticated;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS code text;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS caption text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS hashtags text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS variants jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS platforms text[] DEFAULT '{}'::text[] NOT NULL;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS media_type text DEFAULT 'image'::text NOT NULL;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS media_paths text[] DEFAULT '{}'::text[] NOT NULL;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS slot_id uuid;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS scheduled_at timestamp with time zone;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS status text DEFAULT 'draft'::text NOT NULL;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS author_id uuid DEFAULT auth.uid() NOT NULL;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS submitted_at timestamp with time zone;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS reviewed_by uuid;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS reviewed_at timestamp with time zone;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS review_note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS published_at timestamp with time zone;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS published_by uuid;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS publish_links jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS override_note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS idea_source uuid;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS auto_publish boolean DEFAULT true NOT NULL;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS publish_state jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS publish_attempts integer DEFAULT 0 NOT NULL;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS publish_error text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_posts ADD COLUMN IF NOT EXISTS publish_claimed_at timestamp with time zone;
CREATE TABLE IF NOT EXISTS public.mkt_reviews (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  platform text DEFAULT 'google'::text NOT NULL,
  location text DEFAULT ''::text NOT NULL,
  reviewer_name text DEFAULT ''::text NOT NULL,
  reviewer_phone text DEFAULT ''::text NOT NULL,
  rating integer NOT NULL,
  review_text text DEFAULT ''::text NOT NULL,
  review_date date DEFAULT ((now() AT TIME ZONE 'Asia/Kolkata'::text))::date NOT NULL,
  url text DEFAULT ''::text NOT NULL,
  reply text DEFAULT ''::text NOT NULL,
  replied_at timestamp with time zone,
  ticket_id uuid,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.mkt_reviews TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mkt_reviews TO authenticated;
ALTER TABLE public.mkt_reviews ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.mkt_reviews ADD COLUMN IF NOT EXISTS platform text DEFAULT 'google'::text NOT NULL;
ALTER TABLE public.mkt_reviews ADD COLUMN IF NOT EXISTS location text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_reviews ADD COLUMN IF NOT EXISTS reviewer_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_reviews ADD COLUMN IF NOT EXISTS reviewer_phone text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_reviews ADD COLUMN IF NOT EXISTS rating integer;
ALTER TABLE public.mkt_reviews ADD COLUMN IF NOT EXISTS review_text text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_reviews ADD COLUMN IF NOT EXISTS review_date date DEFAULT ((now() AT TIME ZONE 'Asia/Kolkata'::text))::date NOT NULL;
ALTER TABLE public.mkt_reviews ADD COLUMN IF NOT EXISTS url text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_reviews ADD COLUMN IF NOT EXISTS reply text DEFAULT ''::text NOT NULL;
ALTER TABLE public.mkt_reviews ADD COLUMN IF NOT EXISTS replied_at timestamp with time zone;
ALTER TABLE public.mkt_reviews ADD COLUMN IF NOT EXISTS ticket_id uuid;
ALTER TABLE public.mkt_reviews ADD COLUMN IF NOT EXISTS created_by uuid DEFAULT auth.uid();
ALTER TABLE public.mkt_reviews ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  kind text DEFAULT 'info'::text NOT NULL,
  title text NOT NULL,
  body text DEFAULT ''::text NOT NULL,
  link text DEFAULT ''::text NOT NULL,
  read_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  pushed_at timestamp with time zone
);
GRANT ALL ON public.notifications TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO authenticated;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS kind text DEFAULT 'info'::text NOT NULL;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS body text DEFAULT ''::text NOT NULL;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS link text DEFAULT ''::text NOT NULL;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS read_at timestamp with time zone;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS pushed_at timestamp with time zone;
CREATE TABLE IF NOT EXISTS public.payment_gateway_imports (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  file_name text DEFAULT ''::text NOT NULL,
  uploaded_by uuid DEFAULT auth.uid(),
  total_rows integer DEFAULT 0 NOT NULL,
  matched integer DEFAULT 0 NOT NULL,
  already_verified integer DEFAULT 0 NOT NULL,
  unmatched integer DEFAULT 0 NOT NULL,
  suspect integer DEFAULT 0 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.payment_gateway_imports TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.payment_gateway_imports TO authenticated;
ALTER TABLE public.payment_gateway_imports ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.payment_gateway_imports ADD COLUMN IF NOT EXISTS file_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.payment_gateway_imports ADD COLUMN IF NOT EXISTS uploaded_by uuid DEFAULT auth.uid();
ALTER TABLE public.payment_gateway_imports ADD COLUMN IF NOT EXISTS total_rows integer DEFAULT 0 NOT NULL;
ALTER TABLE public.payment_gateway_imports ADD COLUMN IF NOT EXISTS matched integer DEFAULT 0 NOT NULL;
ALTER TABLE public.payment_gateway_imports ADD COLUMN IF NOT EXISTS already_verified integer DEFAULT 0 NOT NULL;
ALTER TABLE public.payment_gateway_imports ADD COLUMN IF NOT EXISTS unmatched integer DEFAULT 0 NOT NULL;
ALTER TABLE public.payment_gateway_imports ADD COLUMN IF NOT EXISTS suspect integer DEFAULT 0 NOT NULL;
ALTER TABLE public.payment_gateway_imports ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.payment_gateway_rows (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  import_id uuid NOT NULL,
  txn_id text NOT NULL,
  amount numeric(18,2),
  paid_on text DEFAULT ''::text NOT NULL,
  payer text DEFAULT ''::text NOT NULL,
  result text DEFAULT 'unmatched'::text NOT NULL,
  reason text DEFAULT ''::text NOT NULL,
  matched_source text,
  matched_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.payment_gateway_rows TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.payment_gateway_rows TO authenticated;
ALTER TABLE public.payment_gateway_rows ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.payment_gateway_rows ADD COLUMN IF NOT EXISTS import_id uuid;
ALTER TABLE public.payment_gateway_rows ADD COLUMN IF NOT EXISTS txn_id text;
ALTER TABLE public.payment_gateway_rows ADD COLUMN IF NOT EXISTS amount numeric(18,2);
ALTER TABLE public.payment_gateway_rows ADD COLUMN IF NOT EXISTS paid_on text DEFAULT ''::text NOT NULL;
ALTER TABLE public.payment_gateway_rows ADD COLUMN IF NOT EXISTS payer text DEFAULT ''::text NOT NULL;
ALTER TABLE public.payment_gateway_rows ADD COLUMN IF NOT EXISTS result text DEFAULT 'unmatched'::text NOT NULL;
ALTER TABLE public.payment_gateway_rows ADD COLUMN IF NOT EXISTS reason text DEFAULT ''::text NOT NULL;
ALTER TABLE public.payment_gateway_rows ADD COLUMN IF NOT EXISTS matched_source text;
ALTER TABLE public.payment_gateway_rows ADD COLUMN IF NOT EXISTS matched_id uuid;
ALTER TABLE public.payment_gateway_rows ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.payment_nurture_steps (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  source text NOT NULL,
  source_id uuid NOT NULL,
  step text NOT NULL,
  due_at timestamp with time zone NOT NULL,
  done_at timestamp with time zone,
  channel text DEFAULT ''::text NOT NULL,
  task_id uuid,
  note text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.payment_nurture_steps TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.payment_nurture_steps TO authenticated;
ALTER TABLE public.payment_nurture_steps ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.payment_nurture_steps ADD COLUMN IF NOT EXISTS source text;
ALTER TABLE public.payment_nurture_steps ADD COLUMN IF NOT EXISTS source_id uuid;
ALTER TABLE public.payment_nurture_steps ADD COLUMN IF NOT EXISTS step text;
ALTER TABLE public.payment_nurture_steps ADD COLUMN IF NOT EXISTS due_at timestamp with time zone;
ALTER TABLE public.payment_nurture_steps ADD COLUMN IF NOT EXISTS done_at timestamp with time zone;
ALTER TABLE public.payment_nurture_steps ADD COLUMN IF NOT EXISTS channel text DEFAULT ''::text NOT NULL;
ALTER TABLE public.payment_nurture_steps ADD COLUMN IF NOT EXISTS task_id uuid;
ALTER TABLE public.payment_nurture_steps ADD COLUMN IF NOT EXISTS note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.payment_nurture_steps ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.payment_options (
  key text NOT NULL,
  programme text NOT NULL,
  label text NOT NULL,
  payment_link text,
  razorpay_button_id text,
  sort_order integer DEFAULT 0 NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  amount integer,
  embed_code text
);
GRANT ALL ON public.payment_options TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.payment_options TO authenticated;
ALTER TABLE public.payment_options ADD COLUMN IF NOT EXISTS key text;
ALTER TABLE public.payment_options ADD COLUMN IF NOT EXISTS programme text;
ALTER TABLE public.payment_options ADD COLUMN IF NOT EXISTS label text;
ALTER TABLE public.payment_options ADD COLUMN IF NOT EXISTS payment_link text;
ALTER TABLE public.payment_options ADD COLUMN IF NOT EXISTS razorpay_button_id text;
ALTER TABLE public.payment_options ADD COLUMN IF NOT EXISTS sort_order integer DEFAULT 0 NOT NULL;
ALTER TABLE public.payment_options ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.payment_options ADD COLUMN IF NOT EXISTS amount integer;
ALTER TABLE public.payment_options ADD COLUMN IF NOT EXISTS embed_code text;
CREATE TABLE IF NOT EXISTS public.payment_provider_tokens (
  provider text NOT NULL,
  access_token text NOT NULL,
  refresh_token text,
  expires_at timestamp with time zone NOT NULL
);
GRANT ALL ON public.payment_provider_tokens TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.payment_provider_tokens TO authenticated;
ALTER TABLE public.payment_provider_tokens ADD COLUMN IF NOT EXISTS provider text;
ALTER TABLE public.payment_provider_tokens ADD COLUMN IF NOT EXISTS access_token text;
ALTER TABLE public.payment_provider_tokens ADD COLUMN IF NOT EXISTS refresh_token text;
ALTER TABLE public.payment_provider_tokens ADD COLUMN IF NOT EXISTS expires_at timestamp with time zone;
CREATE TABLE IF NOT EXISTS public.payment_verification_log (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  source text NOT NULL,
  record_id uuid NOT NULL,
  txn_id text DEFAULT ''::text NOT NULL,
  action text NOT NULL,
  method text NOT NULL,
  note text DEFAULT ''::text NOT NULL,
  import_id uuid,
  actor_id uuid DEFAULT auth.uid(),
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.payment_verification_log TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.payment_verification_log TO authenticated;
ALTER TABLE public.payment_verification_log ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.payment_verification_log ADD COLUMN IF NOT EXISTS source text;
ALTER TABLE public.payment_verification_log ADD COLUMN IF NOT EXISTS record_id uuid;
ALTER TABLE public.payment_verification_log ADD COLUMN IF NOT EXISTS txn_id text DEFAULT ''::text NOT NULL;
ALTER TABLE public.payment_verification_log ADD COLUMN IF NOT EXISTS action text;
ALTER TABLE public.payment_verification_log ADD COLUMN IF NOT EXISTS method text;
ALTER TABLE public.payment_verification_log ADD COLUMN IF NOT EXISTS note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.payment_verification_log ADD COLUMN IF NOT EXISTS import_id uuid;
ALTER TABLE public.payment_verification_log ADD COLUMN IF NOT EXISTS actor_id uuid DEFAULT auth.uid();
ALTER TABLE public.payment_verification_log ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.people_profiles (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  person_group text NOT NULL,
  slug text NOT NULL,
  name text NOT NULL,
  role text DEFAULT ''::text NOT NULL,
  location text DEFAULT ''::text NOT NULL,
  focus text[] DEFAULT '{}'::text[] NOT NULL,
  summary text DEFAULT ''::text NOT NULL,
  bio text DEFAULT ''::text NOT NULL,
  photo_url text,
  sort_order integer DEFAULT 0 NOT NULL,
  source_application_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  verification_status text DEFAULT 'non_verified'::text NOT NULL,
  verification_by uuid,
  verification_at timestamp with time zone
);
GRANT ALL ON public.people_profiles TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.people_profiles TO authenticated;
ALTER TABLE public.people_profiles ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.people_profiles ADD COLUMN IF NOT EXISTS person_group text;
ALTER TABLE public.people_profiles ADD COLUMN IF NOT EXISTS slug text;
ALTER TABLE public.people_profiles ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.people_profiles ADD COLUMN IF NOT EXISTS role text DEFAULT ''::text NOT NULL;
ALTER TABLE public.people_profiles ADD COLUMN IF NOT EXISTS location text DEFAULT ''::text NOT NULL;
ALTER TABLE public.people_profiles ADD COLUMN IF NOT EXISTS focus text[] DEFAULT '{}'::text[] NOT NULL;
ALTER TABLE public.people_profiles ADD COLUMN IF NOT EXISTS summary text DEFAULT ''::text NOT NULL;
ALTER TABLE public.people_profiles ADD COLUMN IF NOT EXISTS bio text DEFAULT ''::text NOT NULL;
ALTER TABLE public.people_profiles ADD COLUMN IF NOT EXISTS photo_url text;
ALTER TABLE public.people_profiles ADD COLUMN IF NOT EXISTS sort_order integer DEFAULT 0 NOT NULL;
ALTER TABLE public.people_profiles ADD COLUMN IF NOT EXISTS source_application_id uuid;
ALTER TABLE public.people_profiles ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.people_profiles ADD COLUMN IF NOT EXISTS verification_status text DEFAULT 'non_verified'::text NOT NULL;
ALTER TABLE public.people_profiles ADD COLUMN IF NOT EXISTS verification_by uuid;
ALTER TABLE public.people_profiles ADD COLUMN IF NOT EXISTS verification_at timestamp with time zone;
CREATE TABLE IF NOT EXISTS public.pitch_scorecards (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  application_id uuid NOT NULL,
  round text NOT NULL,
  juror_id uuid DEFAULT auth.uid() NOT NULL,
  problem smallint NOT NULL,
  market smallint NOT NULL,
  innovation smallint NOT NULL,
  team smallint NOT NULL,
  feedback text DEFAULT ''::text NOT NULL,
  private_note text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.pitch_scorecards TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pitch_scorecards TO authenticated;
ALTER TABLE public.pitch_scorecards ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.pitch_scorecards ADD COLUMN IF NOT EXISTS application_id uuid;
ALTER TABLE public.pitch_scorecards ADD COLUMN IF NOT EXISTS round text;
ALTER TABLE public.pitch_scorecards ADD COLUMN IF NOT EXISTS juror_id uuid DEFAULT auth.uid() NOT NULL;
ALTER TABLE public.pitch_scorecards ADD COLUMN IF NOT EXISTS problem smallint;
ALTER TABLE public.pitch_scorecards ADD COLUMN IF NOT EXISTS market smallint;
ALTER TABLE public.pitch_scorecards ADD COLUMN IF NOT EXISTS innovation smallint;
ALTER TABLE public.pitch_scorecards ADD COLUMN IF NOT EXISTS team smallint;
ALTER TABLE public.pitch_scorecards ADD COLUMN IF NOT EXISTS feedback text DEFAULT ''::text NOT NULL;
ALTER TABLE public.pitch_scorecards ADD COLUMN IF NOT EXISTS private_note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.pitch_scorecards ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.pitch_scorecards ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.policy_acknowledgements (
  acknowledged_at timestamp with time zone DEFAULT now() NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  policy_id uuid NOT NULL,
  user_id uuid DEFAULT auth.uid() NOT NULL,
  version numeric NOT NULL
);
GRANT ALL ON public.policy_acknowledgements TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.policy_acknowledgements TO authenticated;
ALTER TABLE public.policy_acknowledgements ADD COLUMN IF NOT EXISTS acknowledged_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.policy_acknowledgements ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.policy_acknowledgements ADD COLUMN IF NOT EXISTS policy_id uuid;
ALTER TABLE public.policy_acknowledgements ADD COLUMN IF NOT EXISTS user_id uuid DEFAULT auth.uid() NOT NULL;
ALTER TABLE public.policy_acknowledgements ADD COLUMN IF NOT EXISTS version numeric;
CREATE TABLE IF NOT EXISTS public.profile_verification_events (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  profile_id uuid NOT NULL,
  actor uuid NOT NULL,
  old_status text NOT NULL,
  new_status text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.profile_verification_events TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profile_verification_events TO authenticated;
ALTER TABLE public.profile_verification_events ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.profile_verification_events ADD COLUMN IF NOT EXISTS profile_id uuid;
ALTER TABLE public.profile_verification_events ADD COLUMN IF NOT EXISTS actor uuid;
ALTER TABLE public.profile_verification_events ADD COLUMN IF NOT EXISTS old_status text;
ALTER TABLE public.profile_verification_events ADD COLUMN IF NOT EXISTS new_status text;
ALTER TABLE public.profile_verification_events ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid NOT NULL,
  display_name text DEFAULT ''::text NOT NULL,
  avatar_url text DEFAULT ''::text NOT NULL,
  preferences jsonb DEFAULT '{}'::jsonb NOT NULL
);
GRANT ALL ON public.profiles TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS id uuid;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS display_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url text DEFAULT ''::text NOT NULL;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS preferences jsonb DEFAULT '{}'::jsonb NOT NULL;
CREATE TABLE IF NOT EXISTS public.programme_applications (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  application_code text DEFAULT ''::text NOT NULL,
  programme text NOT NULL,
  full_name text NOT NULL,
  email text NOT NULL,
  phone text NOT NULL,
  amount_paise integer NOT NULL,
  details jsonb DEFAULT '{}'::jsonb NOT NULL,
  status text DEFAULT 'new'::text NOT NULL,
  submission_status text DEFAULT 'lead'::text NOT NULL,
  submitted_at timestamp with time zone,
  admin_notes text DEFAULT ''::text NOT NULL,
  coordinator_code text,
  coordinator_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.programme_applications TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.programme_applications TO authenticated;
ALTER TABLE public.programme_applications ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.programme_applications ADD COLUMN IF NOT EXISTS application_code text DEFAULT ''::text NOT NULL;
ALTER TABLE public.programme_applications ADD COLUMN IF NOT EXISTS programme text;
ALTER TABLE public.programme_applications ADD COLUMN IF NOT EXISTS full_name text;
ALTER TABLE public.programme_applications ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.programme_applications ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE public.programme_applications ADD COLUMN IF NOT EXISTS amount_paise integer;
ALTER TABLE public.programme_applications ADD COLUMN IF NOT EXISTS details jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.programme_applications ADD COLUMN IF NOT EXISTS status text DEFAULT 'new'::text NOT NULL;
ALTER TABLE public.programme_applications ADD COLUMN IF NOT EXISTS submission_status text DEFAULT 'lead'::text NOT NULL;
ALTER TABLE public.programme_applications ADD COLUMN IF NOT EXISTS submitted_at timestamp with time zone;
ALTER TABLE public.programme_applications ADD COLUMN IF NOT EXISTS admin_notes text DEFAULT ''::text NOT NULL;
ALTER TABLE public.programme_applications ADD COLUMN IF NOT EXISTS coordinator_code text;
ALTER TABLE public.programme_applications ADD COLUMN IF NOT EXISTS coordinator_id uuid;
ALTER TABLE public.programme_applications ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.programme_payments (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  programme text DEFAULT ''::text NOT NULL,
  application_id uuid,
  application_kind text,
  amount_paise integer NOT NULL,
  currency text DEFAULT 'INR'::text NOT NULL,
  payer_name text NOT NULL,
  payer_email text NOT NULL,
  payer_phone text DEFAULT ''::text NOT NULL,
  provider text DEFAULT 'zoho'::text NOT NULL,
  provider_payment_id text,
  provider_reference text,
  razorpay_order_id text,
  razorpay_payment_id text,
  status text DEFAULT 'created'::text NOT NULL,
  paid_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  bank_reference text
);
GRANT ALL ON public.programme_payments TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.programme_payments TO authenticated;
ALTER TABLE public.programme_payments ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.programme_payments ADD COLUMN IF NOT EXISTS programme text DEFAULT ''::text NOT NULL;
ALTER TABLE public.programme_payments ADD COLUMN IF NOT EXISTS application_id uuid;
ALTER TABLE public.programme_payments ADD COLUMN IF NOT EXISTS application_kind text;
ALTER TABLE public.programme_payments ADD COLUMN IF NOT EXISTS amount_paise integer;
ALTER TABLE public.programme_payments ADD COLUMN IF NOT EXISTS currency text DEFAULT 'INR'::text NOT NULL;
ALTER TABLE public.programme_payments ADD COLUMN IF NOT EXISTS payer_name text;
ALTER TABLE public.programme_payments ADD COLUMN IF NOT EXISTS payer_email text;
ALTER TABLE public.programme_payments ADD COLUMN IF NOT EXISTS payer_phone text DEFAULT ''::text NOT NULL;
ALTER TABLE public.programme_payments ADD COLUMN IF NOT EXISTS provider text DEFAULT 'zoho'::text NOT NULL;
ALTER TABLE public.programme_payments ADD COLUMN IF NOT EXISTS provider_payment_id text;
ALTER TABLE public.programme_payments ADD COLUMN IF NOT EXISTS provider_reference text;
ALTER TABLE public.programme_payments ADD COLUMN IF NOT EXISTS razorpay_order_id text;
ALTER TABLE public.programme_payments ADD COLUMN IF NOT EXISTS razorpay_payment_id text;
ALTER TABLE public.programme_payments ADD COLUMN IF NOT EXISTS status text DEFAULT 'created'::text NOT NULL;
ALTER TABLE public.programme_payments ADD COLUMN IF NOT EXISTS paid_at timestamp with time zone;
ALTER TABLE public.programme_payments ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.programme_payments ADD COLUMN IF NOT EXISTS bank_reference text;
CREATE TABLE IF NOT EXISTS public.prototype_ai_access_state (
  model_id text NOT NULL,
  status_code integer NOT NULL,
  message text DEFAULT ''::text NOT NULL,
  blocked_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.prototype_ai_access_state TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.prototype_ai_access_state TO authenticated;
ALTER TABLE public.prototype_ai_access_state ADD COLUMN IF NOT EXISTS model_id text;
ALTER TABLE public.prototype_ai_access_state ADD COLUMN IF NOT EXISTS status_code integer;
ALTER TABLE public.prototype_ai_access_state ADD COLUMN IF NOT EXISTS message text DEFAULT ''::text NOT NULL;
ALTER TABLE public.prototype_ai_access_state ADD COLUMN IF NOT EXISTS blocked_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.prototype_submissions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  idea text NOT NULL,
  prototype text NOT NULL,
  funding_goal text DEFAULT ''::text NOT NULL,
  eligibility_context text DEFAULT ''::text NOT NULL,
  ai_output text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.prototype_submissions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.prototype_submissions TO authenticated;
ALTER TABLE public.prototype_submissions ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.prototype_submissions ADD COLUMN IF NOT EXISTS idea text;
ALTER TABLE public.prototype_submissions ADD COLUMN IF NOT EXISTS prototype text;
ALTER TABLE public.prototype_submissions ADD COLUMN IF NOT EXISTS funding_goal text DEFAULT ''::text NOT NULL;
ALTER TABLE public.prototype_submissions ADD COLUMN IF NOT EXISTS eligibility_context text DEFAULT ''::text NOT NULL;
ALTER TABLE public.prototype_submissions ADD COLUMN IF NOT EXISTS ai_output text DEFAULT ''::text NOT NULL;
ALTER TABLE public.prototype_submissions ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  level text DEFAULT 'all'::text NOT NULL,
  user_agent text DEFAULT ''::text NOT NULL,
  last_success_at timestamp with time zone,
  last_error text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.push_subscriptions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_subscriptions TO authenticated;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS endpoint text;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS p256dh text;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS auth text;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS level text DEFAULT 'all'::text NOT NULL;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS user_agent text DEFAULT ''::text NOT NULL;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS last_success_at timestamp with time zone;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS last_error text DEFAULT ''::text NOT NULL;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.referral_named_links (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  code text NOT NULL,
  owner_id uuid NOT NULL,
  name text NOT NULL,
  form_key text,
  note text DEFAULT ''::text NOT NULL,
  active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.referral_named_links TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.referral_named_links TO authenticated;
ALTER TABLE public.referral_named_links ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.referral_named_links ADD COLUMN IF NOT EXISTS code text;
ALTER TABLE public.referral_named_links ADD COLUMN IF NOT EXISTS owner_id uuid;
ALTER TABLE public.referral_named_links ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.referral_named_links ADD COLUMN IF NOT EXISTS form_key text;
ALTER TABLE public.referral_named_links ADD COLUMN IF NOT EXISTS note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.referral_named_links ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.referral_named_links ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.registration_applications (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  application_code text DEFAULT ''::text NOT NULL,
  category text NOT NULL,
  full_name text NOT NULL,
  email text NOT NULL,
  phone text NOT NULL,
  details jsonb DEFAULT '{}'::jsonb NOT NULL,
  document_path text,
  document_name text,
  status text DEFAULT 'new'::text NOT NULL,
  admin_notes text DEFAULT ''::text NOT NULL,
  coordinator_code text,
  coordinator_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  drive_file_url text
);
GRANT ALL ON public.registration_applications TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.registration_applications TO authenticated;
ALTER TABLE public.registration_applications ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.registration_applications ADD COLUMN IF NOT EXISTS application_code text DEFAULT ''::text NOT NULL;
ALTER TABLE public.registration_applications ADD COLUMN IF NOT EXISTS category text;
ALTER TABLE public.registration_applications ADD COLUMN IF NOT EXISTS full_name text;
ALTER TABLE public.registration_applications ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.registration_applications ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE public.registration_applications ADD COLUMN IF NOT EXISTS details jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.registration_applications ADD COLUMN IF NOT EXISTS document_path text;
ALTER TABLE public.registration_applications ADD COLUMN IF NOT EXISTS document_name text;
ALTER TABLE public.registration_applications ADD COLUMN IF NOT EXISTS status text DEFAULT 'new'::text NOT NULL;
ALTER TABLE public.registration_applications ADD COLUMN IF NOT EXISTS admin_notes text DEFAULT ''::text NOT NULL;
ALTER TABLE public.registration_applications ADD COLUMN IF NOT EXISTS coordinator_code text;
ALTER TABLE public.registration_applications ADD COLUMN IF NOT EXISTS coordinator_id uuid;
ALTER TABLE public.registration_applications ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.registration_applications ADD COLUMN IF NOT EXISTS drive_file_url text;
CREATE TABLE IF NOT EXISTS public.request_attachments (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  request_id uuid NOT NULL,
  uploaded_by uuid DEFAULT auth.uid() NOT NULL,
  file_path text NOT NULL,
  file_name text NOT NULL,
  file_size bigint NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.request_attachments TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.request_attachments TO authenticated;
ALTER TABLE public.request_attachments ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.request_attachments ADD COLUMN IF NOT EXISTS request_id uuid;
ALTER TABLE public.request_attachments ADD COLUMN IF NOT EXISTS uploaded_by uuid DEFAULT auth.uid() NOT NULL;
ALTER TABLE public.request_attachments ADD COLUMN IF NOT EXISTS file_path text;
ALTER TABLE public.request_attachments ADD COLUMN IF NOT EXISTS file_name text;
ALTER TABLE public.request_attachments ADD COLUMN IF NOT EXISTS file_size bigint;
ALTER TABLE public.request_attachments ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.request_events (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  request_id uuid NOT NULL,
  actor_id uuid,
  actor_name text DEFAULT 'System'::text NOT NULL,
  action text NOT NULL,
  note text DEFAULT ''::text NOT NULL,
  step text,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.request_events TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.request_events TO authenticated;
ALTER TABLE public.request_events ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.request_events ADD COLUMN IF NOT EXISTS request_id uuid;
ALTER TABLE public.request_events ADD COLUMN IF NOT EXISTS actor_id uuid;
ALTER TABLE public.request_events ADD COLUMN IF NOT EXISTS actor_name text DEFAULT 'System'::text NOT NULL;
ALTER TABLE public.request_events ADD COLUMN IF NOT EXISTS action text;
ALTER TABLE public.request_events ADD COLUMN IF NOT EXISTS note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.request_events ADD COLUMN IF NOT EXISTS step text;
ALTER TABLE public.request_events ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.request_routes (
  type text NOT NULL,
  label text NOT NULL,
  category text DEFAULT 'General'::text NOT NULL,
  audience text DEFAULT 'all'::text NOT NULL,
  kind text DEFAULT 'general'::text NOT NULL,
  steps text[] DEFAULT ARRAY['admin'::text] NOT NULL,
  steps_no_manager text[] DEFAULT ARRAY['admin'::text] NOT NULL,
  sla_hours integer DEFAULT 48 NOT NULL,
  active boolean DEFAULT true NOT NULL,
  sort_order integer DEFAULT 0 NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_by uuid
);
GRANT ALL ON public.request_routes TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.request_routes TO authenticated;
ALTER TABLE public.request_routes ADD COLUMN IF NOT EXISTS type text;
ALTER TABLE public.request_routes ADD COLUMN IF NOT EXISTS label text;
ALTER TABLE public.request_routes ADD COLUMN IF NOT EXISTS category text DEFAULT 'General'::text NOT NULL;
ALTER TABLE public.request_routes ADD COLUMN IF NOT EXISTS audience text DEFAULT 'all'::text NOT NULL;
ALTER TABLE public.request_routes ADD COLUMN IF NOT EXISTS kind text DEFAULT 'general'::text NOT NULL;
ALTER TABLE public.request_routes ADD COLUMN IF NOT EXISTS steps text[] DEFAULT ARRAY['admin'::text] NOT NULL;
ALTER TABLE public.request_routes ADD COLUMN IF NOT EXISTS steps_no_manager text[] DEFAULT ARRAY['admin'::text] NOT NULL;
ALTER TABLE public.request_routes ADD COLUMN IF NOT EXISTS sla_hours integer DEFAULT 48 NOT NULL;
ALTER TABLE public.request_routes ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.request_routes ADD COLUMN IF NOT EXISTS sort_order integer DEFAULT 0 NOT NULL;
ALTER TABLE public.request_routes ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.request_routes ADD COLUMN IF NOT EXISTS updated_by uuid;
CREATE TABLE IF NOT EXISTS public.requests (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  code text NOT NULL,
  type text NOT NULL,
  title text NOT NULL,
  description text DEFAULT ''::text NOT NULL,
  applicant_id uuid NOT NULL,
  applicant_name text NOT NULL,
  applicant_role text NOT NULL,
  manager_id uuid,
  status text DEFAULT 'pending'::text NOT NULL,
  steps text[] NOT NULL,
  step_index integer DEFAULT 0 NOT NULL,
  current_step text,
  from_date date,
  to_date date,
  days numeric,
  amount numeric,
  details jsonb DEFAULT '{}'::jsonb NOT NULL,
  priority text DEFAULT 'normal'::text NOT NULL,
  resolution text DEFAULT ''::text NOT NULL,
  transaction_ref text DEFAULT ''::text NOT NULL,
  proof_path text DEFAULT ''::text NOT NULL,
  due_at timestamp with time zone,
  escalated_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.requests TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.requests TO authenticated;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS code text;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS type text;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS description text DEFAULT ''::text NOT NULL;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS applicant_id uuid;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS applicant_name text;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS applicant_role text;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS manager_id uuid;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending'::text NOT NULL;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS steps text[];
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS step_index integer DEFAULT 0 NOT NULL;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS current_step text;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS from_date date;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS to_date date;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS days numeric;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS amount numeric;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS details jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS priority text DEFAULT 'normal'::text NOT NULL;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS resolution text DEFAULT ''::text NOT NULL;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS transaction_ref text DEFAULT ''::text NOT NULL;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS proof_path text DEFAULT ''::text NOT NULL;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS due_at timestamp with time zone;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS escalated_at timestamp with time zone;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.requests ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.research_feedback (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  request_id uuid NOT NULL,
  relevance integer NOT NULL,
  usefulness integer NOT NULL,
  comment text DEFAULT ''::text NOT NULL,
  created_by uuid DEFAULT auth.uid() NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.research_feedback TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.research_feedback TO authenticated;
ALTER TABLE public.research_feedback ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.research_feedback ADD COLUMN IF NOT EXISTS request_id uuid;
ALTER TABLE public.research_feedback ADD COLUMN IF NOT EXISTS relevance integer;
ALTER TABLE public.research_feedback ADD COLUMN IF NOT EXISTS usefulness integer;
ALTER TABLE public.research_feedback ADD COLUMN IF NOT EXISTS comment text DEFAULT ''::text NOT NULL;
ALTER TABLE public.research_feedback ADD COLUMN IF NOT EXISTS created_by uuid DEFAULT auth.uid() NOT NULL;
ALTER TABLE public.research_feedback ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.research_leads (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company text NOT NULL,
  contact_name text DEFAULT ''::text NOT NULL,
  designation text DEFAULT ''::text NOT NULL,
  phone text DEFAULT ''::text NOT NULL,
  email text DEFAULT ''::text NOT NULL,
  website text DEFAULT ''::text NOT NULL,
  industry text DEFAULT ''::text NOT NULL,
  location text DEFAULT ''::text NOT NULL,
  notes text DEFAULT ''::text NOT NULL,
  verified_at timestamp with time zone,
  verified_by uuid,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.research_leads TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.research_leads TO authenticated;
ALTER TABLE public.research_leads ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.research_leads ADD COLUMN IF NOT EXISTS company text;
ALTER TABLE public.research_leads ADD COLUMN IF NOT EXISTS contact_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.research_leads ADD COLUMN IF NOT EXISTS designation text DEFAULT ''::text NOT NULL;
ALTER TABLE public.research_leads ADD COLUMN IF NOT EXISTS phone text DEFAULT ''::text NOT NULL;
ALTER TABLE public.research_leads ADD COLUMN IF NOT EXISTS email text DEFAULT ''::text NOT NULL;
ALTER TABLE public.research_leads ADD COLUMN IF NOT EXISTS website text DEFAULT ''::text NOT NULL;
ALTER TABLE public.research_leads ADD COLUMN IF NOT EXISTS industry text DEFAULT ''::text NOT NULL;
ALTER TABLE public.research_leads ADD COLUMN IF NOT EXISTS location text DEFAULT ''::text NOT NULL;
ALTER TABLE public.research_leads ADD COLUMN IF NOT EXISTS notes text DEFAULT ''::text NOT NULL;
ALTER TABLE public.research_leads ADD COLUMN IF NOT EXISTS verified_at timestamp with time zone;
ALTER TABLE public.research_leads ADD COLUMN IF NOT EXISTS verified_by uuid;
ALTER TABLE public.research_leads ADD COLUMN IF NOT EXISTS created_by uuid DEFAULT auth.uid();
ALTER TABLE public.research_leads ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.research_leads ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.research_milestones (
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  done_at timestamp with time zone,
  due_date date,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  note text DEFAULT ''::text NOT NULL,
  position integer DEFAULT 0 NOT NULL,
  request_id uuid NOT NULL,
  step text NOT NULL,
  updated_by uuid
);
GRANT ALL ON public.research_milestones TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.research_milestones TO authenticated;
ALTER TABLE public.research_milestones ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.research_milestones ADD COLUMN IF NOT EXISTS done_at timestamp with time zone;
ALTER TABLE public.research_milestones ADD COLUMN IF NOT EXISTS due_date date;
ALTER TABLE public.research_milestones ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.research_milestones ADD COLUMN IF NOT EXISTS note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.research_milestones ADD COLUMN IF NOT EXISTS position integer DEFAULT 0 NOT NULL;
ALTER TABLE public.research_milestones ADD COLUMN IF NOT EXISTS request_id uuid;
ALTER TABLE public.research_milestones ADD COLUMN IF NOT EXISTS step text;
ALTER TABLE public.research_milestones ADD COLUMN IF NOT EXISTS updated_by uuid;
CREATE TABLE IF NOT EXISTS public.research_request_leads (
  request_id uuid NOT NULL,
  lead_id uuid NOT NULL,
  reused boolean DEFAULT false NOT NULL,
  delivered_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.research_request_leads TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.research_request_leads TO authenticated;
ALTER TABLE public.research_request_leads ADD COLUMN IF NOT EXISTS request_id uuid;
ALTER TABLE public.research_request_leads ADD COLUMN IF NOT EXISTS lead_id uuid;
ALTER TABLE public.research_request_leads ADD COLUMN IF NOT EXISTS reused boolean DEFAULT false NOT NULL;
ALTER TABLE public.research_request_leads ADD COLUMN IF NOT EXISTS delivered_at timestamp with time zone;
ALTER TABLE public.research_request_leads ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.research_requests (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  code text DEFAULT ('RES-'::text || upper(substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 16))) NOT NULL,
  title text NOT NULL,
  requested_by uuid DEFAULT auth.uid() NOT NULL,
  requester_name text DEFAULT ''::text NOT NULL,
  department text DEFAULT ''::text NOT NULL,
  criteria text DEFAULT ''::text NOT NULL,
  industry text DEFAULT ''::text NOT NULL,
  location text DEFAULT ''::text NOT NULL,
  quantity integer NOT NULL,
  difficulty text NOT NULL,
  due_date date NOT NULL,
  status text DEFAULT 'open'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.research_requests TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.research_requests TO authenticated;
ALTER TABLE public.research_requests ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.research_requests ADD COLUMN IF NOT EXISTS code text DEFAULT ('RES-'::text || upper(substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 16))) NOT NULL;
ALTER TABLE public.research_requests ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.research_requests ADD COLUMN IF NOT EXISTS requested_by uuid DEFAULT auth.uid() NOT NULL;
ALTER TABLE public.research_requests ADD COLUMN IF NOT EXISTS requester_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.research_requests ADD COLUMN IF NOT EXISTS department text DEFAULT ''::text NOT NULL;
ALTER TABLE public.research_requests ADD COLUMN IF NOT EXISTS criteria text DEFAULT ''::text NOT NULL;
ALTER TABLE public.research_requests ADD COLUMN IF NOT EXISTS industry text DEFAULT ''::text NOT NULL;
ALTER TABLE public.research_requests ADD COLUMN IF NOT EXISTS location text DEFAULT ''::text NOT NULL;
ALTER TABLE public.research_requests ADD COLUMN IF NOT EXISTS quantity integer;
ALTER TABLE public.research_requests ADD COLUMN IF NOT EXISTS difficulty text;
ALTER TABLE public.research_requests ADD COLUMN IF NOT EXISTS due_date date;
ALTER TABLE public.research_requests ADD COLUMN IF NOT EXISTS status text DEFAULT 'open'::text NOT NULL;
ALTER TABLE public.research_requests ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.research_requests ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.rm_communications (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  channel text DEFAULT 'in_app'::text NOT NULL,
  template_key text,
  entity_type text DEFAULT 'deal'::text NOT NULL,
  entity_id uuid,
  deal_code text,
  recipient_label text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  scheduled_at timestamp with time zone,
  status text DEFAULT 'logged'::text NOT NULL,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.rm_communications TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rm_communications TO authenticated;
ALTER TABLE public.rm_communications ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.rm_communications ADD COLUMN IF NOT EXISTS channel text DEFAULT 'in_app'::text NOT NULL;
ALTER TABLE public.rm_communications ADD COLUMN IF NOT EXISTS template_key text;
ALTER TABLE public.rm_communications ADD COLUMN IF NOT EXISTS entity_type text DEFAULT 'deal'::text NOT NULL;
ALTER TABLE public.rm_communications ADD COLUMN IF NOT EXISTS entity_id uuid;
ALTER TABLE public.rm_communications ADD COLUMN IF NOT EXISTS deal_code text;
ALTER TABLE public.rm_communications ADD COLUMN IF NOT EXISTS recipient_label text;
ALTER TABLE public.rm_communications ADD COLUMN IF NOT EXISTS subject text;
ALTER TABLE public.rm_communications ADD COLUMN IF NOT EXISTS body text;
ALTER TABLE public.rm_communications ADD COLUMN IF NOT EXISTS scheduled_at timestamp with time zone;
ALTER TABLE public.rm_communications ADD COLUMN IF NOT EXISTS status text DEFAULT 'logged'::text NOT NULL;
ALTER TABLE public.rm_communications ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.rm_communications ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.rm_due_diligence (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  funding_id uuid,
  bid_id uuid,
  deal_code text,
  startup_name text NOT NULL,
  category text DEFAULT 'business'::text NOT NULL,
  reviewer_name text,
  status text DEFAULT 'open'::text NOT NULL,
  doc_checklist jsonb DEFAULT '{}'::jsonb NOT NULL,
  risk_flags text,
  summary text,
  rm_user_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.rm_due_diligence TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rm_due_diligence TO authenticated;
ALTER TABLE public.rm_due_diligence ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.rm_due_diligence ADD COLUMN IF NOT EXISTS funding_id uuid;
ALTER TABLE public.rm_due_diligence ADD COLUMN IF NOT EXISTS bid_id uuid;
ALTER TABLE public.rm_due_diligence ADD COLUMN IF NOT EXISTS deal_code text;
ALTER TABLE public.rm_due_diligence ADD COLUMN IF NOT EXISTS startup_name text;
ALTER TABLE public.rm_due_diligence ADD COLUMN IF NOT EXISTS category text DEFAULT 'business'::text NOT NULL;
ALTER TABLE public.rm_due_diligence ADD COLUMN IF NOT EXISTS reviewer_name text;
ALTER TABLE public.rm_due_diligence ADD COLUMN IF NOT EXISTS status text DEFAULT 'open'::text NOT NULL;
ALTER TABLE public.rm_due_diligence ADD COLUMN IF NOT EXISTS doc_checklist jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.rm_due_diligence ADD COLUMN IF NOT EXISTS risk_flags text;
ALTER TABLE public.rm_due_diligence ADD COLUMN IF NOT EXISTS summary text;
ALTER TABLE public.rm_due_diligence ADD COLUMN IF NOT EXISTS rm_user_id uuid;
ALTER TABLE public.rm_due_diligence ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.rm_due_diligence ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.rm_escalations (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  category text NOT NULL,
  priority text DEFAULT 'high'::text NOT NULL,
  funding_id uuid,
  bid_id uuid,
  deal_code text,
  title text NOT NULL,
  evidence_notes text,
  target_team text DEFAULT 'admin'::text NOT NULL,
  status text DEFAULT 'open'::text NOT NULL,
  resolution_notes text,
  created_by uuid,
  resolved_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.rm_escalations TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rm_escalations TO authenticated;
ALTER TABLE public.rm_escalations ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.rm_escalations ADD COLUMN IF NOT EXISTS category text;
ALTER TABLE public.rm_escalations ADD COLUMN IF NOT EXISTS priority text DEFAULT 'high'::text NOT NULL;
ALTER TABLE public.rm_escalations ADD COLUMN IF NOT EXISTS funding_id uuid;
ALTER TABLE public.rm_escalations ADD COLUMN IF NOT EXISTS bid_id uuid;
ALTER TABLE public.rm_escalations ADD COLUMN IF NOT EXISTS deal_code text;
ALTER TABLE public.rm_escalations ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.rm_escalations ADD COLUMN IF NOT EXISTS evidence_notes text;
ALTER TABLE public.rm_escalations ADD COLUMN IF NOT EXISTS target_team text DEFAULT 'admin'::text NOT NULL;
ALTER TABLE public.rm_escalations ADD COLUMN IF NOT EXISTS status text DEFAULT 'open'::text NOT NULL;
ALTER TABLE public.rm_escalations ADD COLUMN IF NOT EXISTS resolution_notes text;
ALTER TABLE public.rm_escalations ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.rm_escalations ADD COLUMN IF NOT EXISTS resolved_by uuid;
ALTER TABLE public.rm_escalations ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.rm_escalations ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.rm_jury_requests (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  funding_id uuid,
  startup_name text NOT NULL,
  source text DEFAULT 'rm_recommended'::text NOT NULL,
  evaluation_type text DEFAULT 'valuation_and_tagging'::text NOT NULL,
  requested_tags text[] DEFAULT '{}'::text[] NOT NULL,
  recommended_reason text,
  startup_consent boolean DEFAULT false NOT NULL,
  priority text DEFAULT 'medium'::text NOT NULL,
  status text DEFAULT 'pending_rm_review'::text NOT NULL,
  valuation_method text,
  estimated_valuation numeric,
  valuation_range text,
  valuation_date date,
  jury_decision_summary text,
  approved_tags text[] DEFAULT '{}'::text[] NOT NULL,
  jury_queries text,
  rm_response text,
  rm_user_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  applicant_user_id uuid,
  assigned_jury_id uuid,
  assigned_jury_name text,
  valuation_assumptions text,
  valuation_limitations text,
  confidence_level text,
  jury_decision text,
  jury_feedback text,
  conflict_declared boolean DEFAULT false NOT NULL,
  conflict_notes text,
  circulation_status text DEFAULT 'not_requested'::text NOT NULL,
  circulation_approved_by uuid,
  circulation_approved_at timestamp with time zone,
  fee_amount numeric DEFAULT 0 NOT NULL,
  fee_status text DEFAULT 'waived'::text NOT NULL,
  fee_reference text
);
GRANT ALL ON public.rm_jury_requests TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rm_jury_requests TO authenticated;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS funding_id uuid;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS startup_name text;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS source text DEFAULT 'rm_recommended'::text NOT NULL;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS evaluation_type text DEFAULT 'valuation_and_tagging'::text NOT NULL;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS requested_tags text[] DEFAULT '{}'::text[] NOT NULL;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS recommended_reason text;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS startup_consent boolean DEFAULT false NOT NULL;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS priority text DEFAULT 'medium'::text NOT NULL;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending_rm_review'::text NOT NULL;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS valuation_method text;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS estimated_valuation numeric;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS valuation_range text;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS valuation_date date;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS jury_decision_summary text;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS approved_tags text[] DEFAULT '{}'::text[] NOT NULL;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS jury_queries text;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS rm_response text;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS rm_user_id uuid;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS applicant_user_id uuid;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS assigned_jury_id uuid;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS assigned_jury_name text;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS valuation_assumptions text;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS valuation_limitations text;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS confidence_level text;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS jury_decision text;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS jury_feedback text;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS conflict_declared boolean DEFAULT false NOT NULL;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS conflict_notes text;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS circulation_status text DEFAULT 'not_requested'::text NOT NULL;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS circulation_approved_by uuid;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS circulation_approved_at timestamp with time zone;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS fee_amount numeric DEFAULT 0 NOT NULL;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS fee_status text DEFAULT 'waived'::text NOT NULL;
ALTER TABLE public.rm_jury_requests ADD COLUMN IF NOT EXISTS fee_reference text;
CREATE TABLE IF NOT EXISTS public.rm_post_investment (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  bid_id uuid,
  deal_code text NOT NULL,
  startup_name text NOT NULL,
  investor_code text,
  relationship_health text DEFAULT 'healthy'::text NOT NULL,
  next_report_due date,
  last_report_status text DEFAULT 'pending'::text NOT NULL,
  tranche_status text DEFAULT 'active'::text NOT NULL,
  milestone_notes text,
  follow_up_date date,
  rm_user_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.rm_post_investment TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rm_post_investment TO authenticated;
ALTER TABLE public.rm_post_investment ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.rm_post_investment ADD COLUMN IF NOT EXISTS bid_id uuid;
ALTER TABLE public.rm_post_investment ADD COLUMN IF NOT EXISTS deal_code text;
ALTER TABLE public.rm_post_investment ADD COLUMN IF NOT EXISTS startup_name text;
ALTER TABLE public.rm_post_investment ADD COLUMN IF NOT EXISTS investor_code text;
ALTER TABLE public.rm_post_investment ADD COLUMN IF NOT EXISTS relationship_health text DEFAULT 'healthy'::text NOT NULL;
ALTER TABLE public.rm_post_investment ADD COLUMN IF NOT EXISTS next_report_due date;
ALTER TABLE public.rm_post_investment ADD COLUMN IF NOT EXISTS last_report_status text DEFAULT 'pending'::text NOT NULL;
ALTER TABLE public.rm_post_investment ADD COLUMN IF NOT EXISTS tranche_status text DEFAULT 'active'::text NOT NULL;
ALTER TABLE public.rm_post_investment ADD COLUMN IF NOT EXISTS milestone_notes text;
ALTER TABLE public.rm_post_investment ADD COLUMN IF NOT EXISTS follow_up_date date;
ALTER TABLE public.rm_post_investment ADD COLUMN IF NOT EXISTS rm_user_id uuid;
ALTER TABLE public.rm_post_investment ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.rm_post_investment ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.rm_work_items (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  task_code text DEFAULT ('RM-'::text || upper(substr((gen_random_uuid())::text, 1, 6))) NOT NULL,
  title text NOT NULL,
  category text DEFAULT 'general'::text NOT NULL,
  entity_type text DEFAULT 'startup'::text NOT NULL,
  entity_id uuid,
  startup_name text,
  deal_code text,
  assigned_rm_id uuid,
  priority text DEFAULT 'medium'::text NOT NULL,
  status text DEFAULT 'new'::text NOT NULL,
  due_date date,
  pending_reason text,
  internal_notes text,
  completion_remarks text,
  completed_at timestamp with time zone,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.rm_work_items TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rm_work_items TO authenticated;
ALTER TABLE public.rm_work_items ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.rm_work_items ADD COLUMN IF NOT EXISTS task_code text DEFAULT ('RM-'::text || upper(substr((gen_random_uuid())::text, 1, 6))) NOT NULL;
ALTER TABLE public.rm_work_items ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.rm_work_items ADD COLUMN IF NOT EXISTS category text DEFAULT 'general'::text NOT NULL;
ALTER TABLE public.rm_work_items ADD COLUMN IF NOT EXISTS entity_type text DEFAULT 'startup'::text NOT NULL;
ALTER TABLE public.rm_work_items ADD COLUMN IF NOT EXISTS entity_id uuid;
ALTER TABLE public.rm_work_items ADD COLUMN IF NOT EXISTS startup_name text;
ALTER TABLE public.rm_work_items ADD COLUMN IF NOT EXISTS deal_code text;
ALTER TABLE public.rm_work_items ADD COLUMN IF NOT EXISTS assigned_rm_id uuid;
ALTER TABLE public.rm_work_items ADD COLUMN IF NOT EXISTS priority text DEFAULT 'medium'::text NOT NULL;
ALTER TABLE public.rm_work_items ADD COLUMN IF NOT EXISTS status text DEFAULT 'new'::text NOT NULL;
ALTER TABLE public.rm_work_items ADD COLUMN IF NOT EXISTS due_date date;
ALTER TABLE public.rm_work_items ADD COLUMN IF NOT EXISTS pending_reason text;
ALTER TABLE public.rm_work_items ADD COLUMN IF NOT EXISTS internal_notes text;
ALTER TABLE public.rm_work_items ADD COLUMN IF NOT EXISTS completion_remarks text;
ALTER TABLE public.rm_work_items ADD COLUMN IF NOT EXISTS completed_at timestamp with time zone;
ALTER TABLE public.rm_work_items ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.rm_work_items ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.rm_work_items ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.settings_change_log (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  area text NOT NULL,
  item text NOT NULL,
  action text NOT NULL,
  actor_id uuid,
  actor_name text DEFAULT 'System'::text NOT NULL,
  changes jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.settings_change_log TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.settings_change_log TO authenticated;
ALTER TABLE public.settings_change_log ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.settings_change_log ADD COLUMN IF NOT EXISTS area text;
ALTER TABLE public.settings_change_log ADD COLUMN IF NOT EXISTS item text;
ALTER TABLE public.settings_change_log ADD COLUMN IF NOT EXISTS action text;
ALTER TABLE public.settings_change_log ADD COLUMN IF NOT EXISTS actor_id uuid;
ALTER TABLE public.settings_change_log ADD COLUMN IF NOT EXISTS actor_name text DEFAULT 'System'::text NOT NULL;
ALTER TABLE public.settings_change_log ADD COLUMN IF NOT EXISTS changes jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.settings_change_log ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.sheet_mirror_queue (
  id bigint NOT NULL,
  source_table text NOT NULL,
  row_id uuid NOT NULL,
  kind text DEFAULT 'row'::text NOT NULL,
  queued_at timestamp with time zone DEFAULT now() NOT NULL,
  attempts integer DEFAULT 0 NOT NULL,
  last_error text DEFAULT ''::text NOT NULL
);
GRANT ALL ON public.sheet_mirror_queue TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sheet_mirror_queue TO authenticated;
ALTER TABLE public.sheet_mirror_queue ADD COLUMN IF NOT EXISTS id bigint;
ALTER TABLE public.sheet_mirror_queue ADD COLUMN IF NOT EXISTS source_table text;
ALTER TABLE public.sheet_mirror_queue ADD COLUMN IF NOT EXISTS row_id uuid;
ALTER TABLE public.sheet_mirror_queue ADD COLUMN IF NOT EXISTS kind text DEFAULT 'row'::text NOT NULL;
ALTER TABLE public.sheet_mirror_queue ADD COLUMN IF NOT EXISTS queued_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.sheet_mirror_queue ADD COLUMN IF NOT EXISTS attempts integer DEFAULT 0 NOT NULL;
ALTER TABLE public.sheet_mirror_queue ADD COLUMN IF NOT EXISTS last_error text DEFAULT ''::text NOT NULL;
CREATE TABLE IF NOT EXISTS public.site_errors (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  session_id text,
  path text NOT NULL,
  kind text NOT NULL,
  name text,
  message text NOT NULL,
  source text,
  browser text,
  device text,
  resolved boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.site_errors TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.site_errors TO authenticated;
ALTER TABLE public.site_errors ADD COLUMN IF NOT EXISTS id bigint GENERATED ALWAYS AS IDENTITY;
ALTER TABLE public.site_errors ADD COLUMN IF NOT EXISTS session_id text;
ALTER TABLE public.site_errors ADD COLUMN IF NOT EXISTS path text;
ALTER TABLE public.site_errors ADD COLUMN IF NOT EXISTS kind text;
ALTER TABLE public.site_errors ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.site_errors ADD COLUMN IF NOT EXISTS message text;
ALTER TABLE public.site_errors ADD COLUMN IF NOT EXISTS source text;
ALTER TABLE public.site_errors ADD COLUMN IF NOT EXISTS browser text;
ALTER TABLE public.site_errors ADD COLUMN IF NOT EXISTS device text;
ALTER TABLE public.site_errors ADD COLUMN IF NOT EXISTS resolved boolean DEFAULT false NOT NULL;
ALTER TABLE public.site_errors ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.site_page_views (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  session_id text NOT NULL,
  path text NOT NULL,
  referrer_host text,
  source text DEFAULT 'direct'::text NOT NULL,
  device text,
  browser text,
  os text,
  country text,
  load_ms integer,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  ip text
);
GRANT ALL ON public.site_page_views TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.site_page_views TO authenticated;
ALTER TABLE public.site_page_views ADD COLUMN IF NOT EXISTS id bigint GENERATED ALWAYS AS IDENTITY;
ALTER TABLE public.site_page_views ADD COLUMN IF NOT EXISTS session_id text;
ALTER TABLE public.site_page_views ADD COLUMN IF NOT EXISTS path text;
ALTER TABLE public.site_page_views ADD COLUMN IF NOT EXISTS referrer_host text;
ALTER TABLE public.site_page_views ADD COLUMN IF NOT EXISTS source text DEFAULT 'direct'::text NOT NULL;
ALTER TABLE public.site_page_views ADD COLUMN IF NOT EXISTS device text;
ALTER TABLE public.site_page_views ADD COLUMN IF NOT EXISTS browser text;
ALTER TABLE public.site_page_views ADD COLUMN IF NOT EXISTS os text;
ALTER TABLE public.site_page_views ADD COLUMN IF NOT EXISTS country text;
ALTER TABLE public.site_page_views ADD COLUMN IF NOT EXISTS load_ms integer;
ALTER TABLE public.site_page_views ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.site_page_views ADD COLUMN IF NOT EXISTS ip text;
CREATE TABLE IF NOT EXISTS public.staff_library_files (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  owner_id uuid DEFAULT auth.uid() NOT NULL,
  object_path text NOT NULL,
  file_name text NOT NULL,
  file_type text DEFAULT ''::text NOT NULL,
  size_bytes bigint DEFAULT 0 NOT NULL,
  ai_category text,
  ai_labels text[] DEFAULT '{}'::text[] NOT NULL,
  ai_description text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.staff_library_files TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_library_files TO authenticated;
ALTER TABLE public.staff_library_files ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.staff_library_files ADD COLUMN IF NOT EXISTS owner_id uuid DEFAULT auth.uid() NOT NULL;
ALTER TABLE public.staff_library_files ADD COLUMN IF NOT EXISTS object_path text;
ALTER TABLE public.staff_library_files ADD COLUMN IF NOT EXISTS file_name text;
ALTER TABLE public.staff_library_files ADD COLUMN IF NOT EXISTS file_type text DEFAULT ''::text NOT NULL;
ALTER TABLE public.staff_library_files ADD COLUMN IF NOT EXISTS size_bytes bigint DEFAULT 0 NOT NULL;
ALTER TABLE public.staff_library_files ADD COLUMN IF NOT EXISTS ai_category text;
ALTER TABLE public.staff_library_files ADD COLUMN IF NOT EXISTS ai_labels text[] DEFAULT '{}'::text[] NOT NULL;
ALTER TABLE public.staff_library_files ADD COLUMN IF NOT EXISTS ai_description text;
ALTER TABLE public.staff_library_files ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.staff_library_files ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.staff_profiles (
  user_id uuid NOT NULL,
  photo_path text,
  full_name text DEFAULT ''::text NOT NULL,
  preferred_name text,
  headline text,
  about text,
  work_phone text,
  personal_phone text,
  personal_email text,
  date_of_birth date,
  gender text,
  blood_group text,
  current_address text,
  permanent_address text,
  city text,
  state text,
  pincode text,
  emergency_name text,
  emergency_relation text,
  emergency_phone text,
  qualification text,
  institute text,
  passing_year integer,
  experience_years numeric(4,1),
  previous_employer text,
  skills text[] DEFAULT '{}'::text[] NOT NULL,
  languages text[] DEFAULT '{}'::text[] NOT NULL,
  linkedin_url text,
  completed_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.staff_profiles TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_profiles TO authenticated;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS photo_path text;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS full_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS preferred_name text;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS headline text;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS about text;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS work_phone text;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS personal_phone text;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS personal_email text;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS date_of_birth date;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS gender text;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS blood_group text;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS current_address text;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS permanent_address text;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS city text;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS state text;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS pincode text;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS emergency_name text;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS emergency_relation text;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS emergency_phone text;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS qualification text;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS institute text;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS passing_year integer;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS experience_years numeric(4,1);
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS previous_employer text;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS skills text[] DEFAULT '{}'::text[] NOT NULL;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS languages text[] DEFAULT '{}'::text[] NOT NULL;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS linkedin_url text;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS completed_at timestamp with time zone;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.staff_profiles ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.staff_whatsapp_verifications (
  user_id uuid NOT NULL,
  phone text NOT NULL,
  verified_at timestamp with time zone,
  code_hash text,
  code_expires_at timestamp with time zone,
  tries integer DEFAULT 0 NOT NULL,
  sends_today integer DEFAULT 0 NOT NULL,
  sends_day date,
  last_sent_at timestamp with time zone,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.staff_whatsapp_verifications TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_whatsapp_verifications TO authenticated;
ALTER TABLE public.staff_whatsapp_verifications ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.staff_whatsapp_verifications ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE public.staff_whatsapp_verifications ADD COLUMN IF NOT EXISTS verified_at timestamp with time zone;
ALTER TABLE public.staff_whatsapp_verifications ADD COLUMN IF NOT EXISTS code_hash text;
ALTER TABLE public.staff_whatsapp_verifications ADD COLUMN IF NOT EXISTS code_expires_at timestamp with time zone;
ALTER TABLE public.staff_whatsapp_verifications ADD COLUMN IF NOT EXISTS tries integer DEFAULT 0 NOT NULL;
ALTER TABLE public.staff_whatsapp_verifications ADD COLUMN IF NOT EXISTS sends_today integer DEFAULT 0 NOT NULL;
ALTER TABLE public.staff_whatsapp_verifications ADD COLUMN IF NOT EXISTS sends_day date;
ALTER TABLE public.staff_whatsapp_verifications ADD COLUMN IF NOT EXISTS last_sent_at timestamp with time zone;
ALTER TABLE public.staff_whatsapp_verifications ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.support_chat_messages (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  chat_id uuid NOT NULL,
  sender_id uuid,
  sender_kind text NOT NULL,
  sender_name text DEFAULT ''::text NOT NULL,
  body text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.support_chat_messages TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.support_chat_messages TO authenticated;
ALTER TABLE public.support_chat_messages ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.support_chat_messages ADD COLUMN IF NOT EXISTS chat_id uuid;
ALTER TABLE public.support_chat_messages ADD COLUMN IF NOT EXISTS sender_id uuid;
ALTER TABLE public.support_chat_messages ADD COLUMN IF NOT EXISTS sender_kind text;
ALTER TABLE public.support_chat_messages ADD COLUMN IF NOT EXISTS sender_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.support_chat_messages ADD COLUMN IF NOT EXISTS body text;
ALTER TABLE public.support_chat_messages ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.support_chats (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  customer_id uuid NOT NULL,
  customer_name text DEFAULT ''::text NOT NULL,
  customer_email text DEFAULT ''::text NOT NULL,
  started_from text DEFAULT ''::text NOT NULL,
  status text DEFAULT 'waiting'::text NOT NULL,
  assigned_to uuid,
  assigned_name text DEFAULT ''::text NOT NULL,
  last_message_at timestamp with time zone DEFAULT now() NOT NULL,
  last_message_preview text DEFAULT ''::text NOT NULL,
  last_sender text DEFAULT 'customer'::text NOT NULL,
  customer_seen_at timestamp with time zone,
  customer_typing_until timestamp with time zone,
  customer_viewing boolean DEFAULT false NOT NULL,
  customer_read_at timestamp with time zone,
  staff_seen_at timestamp with time zone,
  staff_typing_until timestamp with time zone,
  staff_read_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  resolved_at timestamp with time zone
);
GRANT ALL ON public.support_chats TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.support_chats TO authenticated;
ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS customer_id uuid;
ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS customer_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS customer_email text DEFAULT ''::text NOT NULL;
ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS started_from text DEFAULT ''::text NOT NULL;
ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS status text DEFAULT 'waiting'::text NOT NULL;
ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS assigned_to uuid;
ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS assigned_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS last_message_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS last_message_preview text DEFAULT ''::text NOT NULL;
ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS last_sender text DEFAULT 'customer'::text NOT NULL;
ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS customer_seen_at timestamp with time zone;
ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS customer_typing_until timestamp with time zone;
ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS customer_viewing boolean DEFAULT false NOT NULL;
ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS customer_read_at timestamp with time zone;
ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS staff_seen_at timestamp with time zone;
ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS staff_typing_until timestamp with time zone;
ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS staff_read_at timestamp with time zone;
ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.support_chats ADD COLUMN IF NOT EXISTS resolved_at timestamp with time zone;
CREATE TABLE IF NOT EXISTS public.support_escalations (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  ticket_ref text NOT NULL,
  module text DEFAULT 'general'::text NOT NULL,
  category text NOT NULL,
  level text DEFAULT 'L1'::text NOT NULL,
  target_department text DEFAULT 'support'::text NOT NULL,
  sla_hours integer DEFAULT 24 NOT NULL,
  summary text NOT NULL,
  coordination_notes text,
  status text DEFAULT 'open'::text NOT NULL,
  created_by uuid,
  assigned_to uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.support_escalations TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.support_escalations TO authenticated;
ALTER TABLE public.support_escalations ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.support_escalations ADD COLUMN IF NOT EXISTS ticket_ref text;
ALTER TABLE public.support_escalations ADD COLUMN IF NOT EXISTS module text DEFAULT 'general'::text NOT NULL;
ALTER TABLE public.support_escalations ADD COLUMN IF NOT EXISTS category text;
ALTER TABLE public.support_escalations ADD COLUMN IF NOT EXISTS level text DEFAULT 'L1'::text NOT NULL;
ALTER TABLE public.support_escalations ADD COLUMN IF NOT EXISTS target_department text DEFAULT 'support'::text NOT NULL;
ALTER TABLE public.support_escalations ADD COLUMN IF NOT EXISTS sla_hours integer DEFAULT 24 NOT NULL;
ALTER TABLE public.support_escalations ADD COLUMN IF NOT EXISTS summary text;
ALTER TABLE public.support_escalations ADD COLUMN IF NOT EXISTS coordination_notes text;
ALTER TABLE public.support_escalations ADD COLUMN IF NOT EXISTS status text DEFAULT 'open'::text NOT NULL;
ALTER TABLE public.support_escalations ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.support_escalations ADD COLUMN IF NOT EXISTS assigned_to uuid;
ALTER TABLE public.support_escalations ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.support_escalations ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.support_kb_articles (
  body text DEFAULT ''::text NOT NULL,
  category text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  created_by uuid,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  status text DEFAULT 'draft'::text NOT NULL,
  tags text DEFAULT ''::text NOT NULL,
  title text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_by uuid,
  version integer DEFAULT 1 NOT NULL
);
GRANT ALL ON public.support_kb_articles TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.support_kb_articles TO authenticated;
ALTER TABLE public.support_kb_articles ADD COLUMN IF NOT EXISTS body text DEFAULT ''::text NOT NULL;
ALTER TABLE public.support_kb_articles ADD COLUMN IF NOT EXISTS category text DEFAULT ''::text NOT NULL;
ALTER TABLE public.support_kb_articles ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.support_kb_articles ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.support_kb_articles ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.support_kb_articles ADD COLUMN IF NOT EXISTS status text DEFAULT 'draft'::text NOT NULL;
ALTER TABLE public.support_kb_articles ADD COLUMN IF NOT EXISTS tags text DEFAULT ''::text NOT NULL;
ALTER TABLE public.support_kb_articles ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.support_kb_articles ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.support_kb_articles ADD COLUMN IF NOT EXISTS updated_by uuid;
ALTER TABLE public.support_kb_articles ADD COLUMN IF NOT EXISTS version integer DEFAULT 1 NOT NULL;
CREATE TABLE IF NOT EXISTS public.target_revisions (
  action text NOT NULL,
  changed_by uuid NOT NULL,
  changed_by_name text DEFAULT ''::text NOT NULL,
  changed_by_role text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  month date NOT NULL,
  new_calls integer NOT NULL,
  new_revenue numeric NOT NULL,
  new_wins integer NOT NULL,
  old_calls integer,
  old_revenue numeric,
  old_wins integer,
  owner_id uuid NOT NULL,
  reason text DEFAULT ''::text NOT NULL
);
GRANT ALL ON public.target_revisions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.target_revisions TO authenticated;
ALTER TABLE public.target_revisions ADD COLUMN IF NOT EXISTS action text;
ALTER TABLE public.target_revisions ADD COLUMN IF NOT EXISTS changed_by uuid;
ALTER TABLE public.target_revisions ADD COLUMN IF NOT EXISTS changed_by_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.target_revisions ADD COLUMN IF NOT EXISTS changed_by_role text;
ALTER TABLE public.target_revisions ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.target_revisions ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.target_revisions ADD COLUMN IF NOT EXISTS month date;
ALTER TABLE public.target_revisions ADD COLUMN IF NOT EXISTS new_calls integer;
ALTER TABLE public.target_revisions ADD COLUMN IF NOT EXISTS new_revenue numeric;
ALTER TABLE public.target_revisions ADD COLUMN IF NOT EXISTS new_wins integer;
ALTER TABLE public.target_revisions ADD COLUMN IF NOT EXISTS old_calls integer;
ALTER TABLE public.target_revisions ADD COLUMN IF NOT EXISTS old_revenue numeric;
ALTER TABLE public.target_revisions ADD COLUMN IF NOT EXISTS old_wins integer;
ALTER TABLE public.target_revisions ADD COLUMN IF NOT EXISTS owner_id uuid;
ALTER TABLE public.target_revisions ADD COLUMN IF NOT EXISTS reason text DEFAULT ''::text NOT NULL;
CREATE TABLE IF NOT EXISTS public.ui_translations (
  source text NOT NULL,
  hinglish text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.ui_translations TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ui_translations TO authenticated;
ALTER TABLE public.ui_translations ADD COLUMN IF NOT EXISTS source text;
ALTER TABLE public.ui_translations ADD COLUMN IF NOT EXISTS hinglish text;
ALTER TABLE public.ui_translations ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.uploaded_files (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  bucket text NOT NULL,
  object_path text NOT NULL,
  section text NOT NULL,
  file_name text NOT NULL,
  file_type text DEFAULT ''::text NOT NULL,
  size_bytes bigint DEFAULT 0 NOT NULL,
  uploaded_at timestamp with time zone DEFAULT now() NOT NULL,
  status text DEFAULT 'waiting'::text NOT NULL,
  drive_file_id text,
  drive_link text,
  attempts integer DEFAULT 0 NOT NULL,
  last_error text DEFAULT ''::text NOT NULL,
  copied_at timestamp with time zone
);
GRANT ALL ON public.uploaded_files TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.uploaded_files TO authenticated;
ALTER TABLE public.uploaded_files ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.uploaded_files ADD COLUMN IF NOT EXISTS bucket text;
ALTER TABLE public.uploaded_files ADD COLUMN IF NOT EXISTS object_path text;
ALTER TABLE public.uploaded_files ADD COLUMN IF NOT EXISTS section text;
ALTER TABLE public.uploaded_files ADD COLUMN IF NOT EXISTS file_name text;
ALTER TABLE public.uploaded_files ADD COLUMN IF NOT EXISTS file_type text DEFAULT ''::text NOT NULL;
ALTER TABLE public.uploaded_files ADD COLUMN IF NOT EXISTS size_bytes bigint DEFAULT 0 NOT NULL;
ALTER TABLE public.uploaded_files ADD COLUMN IF NOT EXISTS uploaded_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.uploaded_files ADD COLUMN IF NOT EXISTS status text DEFAULT 'waiting'::text NOT NULL;
ALTER TABLE public.uploaded_files ADD COLUMN IF NOT EXISTS drive_file_id text;
ALTER TABLE public.uploaded_files ADD COLUMN IF NOT EXISTS drive_link text;
ALTER TABLE public.uploaded_files ADD COLUMN IF NOT EXISTS attempts integer DEFAULT 0 NOT NULL;
ALTER TABLE public.uploaded_files ADD COLUMN IF NOT EXISTS last_error text DEFAULT ''::text NOT NULL;
ALTER TABLE public.uploaded_files ADD COLUMN IF NOT EXISTS copied_at timestamp with time zone;
CREATE TABLE IF NOT EXISTS public.user_activity_logs (
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  dashboard text DEFAULT ''::text NOT NULL,
  email text DEFAULT ''::text NOT NULL,
  event text NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  path text DEFAULT ''::text NOT NULL,
  section text DEFAULT ''::text NOT NULL,
  user_agent text DEFAULT ''::text NOT NULL,
  user_id uuid NOT NULL
);
GRANT ALL ON public.user_activity_logs TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_activity_logs TO authenticated;
ALTER TABLE public.user_activity_logs ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.user_activity_logs ADD COLUMN IF NOT EXISTS dashboard text DEFAULT ''::text NOT NULL;
ALTER TABLE public.user_activity_logs ADD COLUMN IF NOT EXISTS email text DEFAULT ''::text NOT NULL;
ALTER TABLE public.user_activity_logs ADD COLUMN IF NOT EXISTS event text;
ALTER TABLE public.user_activity_logs ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.user_activity_logs ADD COLUMN IF NOT EXISTS path text DEFAULT ''::text NOT NULL;
ALTER TABLE public.user_activity_logs ADD COLUMN IF NOT EXISTS section text DEFAULT ''::text NOT NULL;
ALTER TABLE public.user_activity_logs ADD COLUMN IF NOT EXISTS user_agent text DEFAULT ''::text NOT NULL;
ALTER TABLE public.user_activity_logs ADD COLUMN IF NOT EXISTS user_id uuid;
CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  role app_role NOT NULL
);
GRANT ALL ON public.user_roles TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_roles TO authenticated;
ALTER TABLE public.user_roles ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.user_roles ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.user_roles ADD COLUMN IF NOT EXISTS role app_role;
CREATE TABLE IF NOT EXISTS public.venture_clients (
  assigned_bde uuid,
  category text DEFAULT 'idea'::text NOT NULL,
  cin text DEFAULT ''::text NOT NULL,
  city text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  email text DEFAULT ''::text NOT NULL,
  founder_name text DEFAULT ''::text NOT NULL,
  gst text DEFAULT ''::text NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  internal_notes text DEFAULT ''::text NOT NULL,
  kind text DEFAULT 'startup'::text NOT NULL,
  monthly_revenue numeric,
  name text NOT NULL,
  owner_user_id uuid,
  phone text DEFAULT ''::text NOT NULL,
  pitch text DEFAULT ''::text NOT NULL,
  sector text DEFAULT ''::text NOT NULL,
  status text DEFAULT 'active'::text NOT NULL,
  team_size integer,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  website text DEFAULT ''::text NOT NULL,
  pitch_deck jsonb DEFAULT '{}'::jsonb NOT NULL
);
GRANT ALL ON public.venture_clients TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.venture_clients TO authenticated;
ALTER TABLE public.venture_clients ADD COLUMN IF NOT EXISTS assigned_bde uuid;
ALTER TABLE public.venture_clients ADD COLUMN IF NOT EXISTS category text DEFAULT 'idea'::text NOT NULL;
ALTER TABLE public.venture_clients ADD COLUMN IF NOT EXISTS cin text DEFAULT ''::text NOT NULL;
ALTER TABLE public.venture_clients ADD COLUMN IF NOT EXISTS city text DEFAULT ''::text NOT NULL;
ALTER TABLE public.venture_clients ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.venture_clients ADD COLUMN IF NOT EXISTS email text DEFAULT ''::text NOT NULL;
ALTER TABLE public.venture_clients ADD COLUMN IF NOT EXISTS founder_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.venture_clients ADD COLUMN IF NOT EXISTS gst text DEFAULT ''::text NOT NULL;
ALTER TABLE public.venture_clients ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.venture_clients ADD COLUMN IF NOT EXISTS internal_notes text DEFAULT ''::text NOT NULL;
ALTER TABLE public.venture_clients ADD COLUMN IF NOT EXISTS kind text DEFAULT 'startup'::text NOT NULL;
ALTER TABLE public.venture_clients ADD COLUMN IF NOT EXISTS monthly_revenue numeric;
ALTER TABLE public.venture_clients ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.venture_clients ADD COLUMN IF NOT EXISTS owner_user_id uuid;
ALTER TABLE public.venture_clients ADD COLUMN IF NOT EXISTS phone text DEFAULT ''::text NOT NULL;
ALTER TABLE public.venture_clients ADD COLUMN IF NOT EXISTS pitch text DEFAULT ''::text NOT NULL;
ALTER TABLE public.venture_clients ADD COLUMN IF NOT EXISTS sector text DEFAULT ''::text NOT NULL;
ALTER TABLE public.venture_clients ADD COLUMN IF NOT EXISTS status text DEFAULT 'active'::text NOT NULL;
ALTER TABLE public.venture_clients ADD COLUMN IF NOT EXISTS team_size integer;
ALTER TABLE public.venture_clients ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.venture_clients ADD COLUMN IF NOT EXISTS website text DEFAULT ''::text NOT NULL;
ALTER TABLE public.venture_clients ADD COLUMN IF NOT EXISTS pitch_deck jsonb DEFAULT '{}'::jsonb NOT NULL;
CREATE TABLE IF NOT EXISTS public.venture_documents (
  application_id uuid,
  client_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  doc_type text NOT NULL,
  file_name text DEFAULT ''::text NOT NULL,
  file_path text,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  requested_by uuid,
  review_note text DEFAULT ''::text NOT NULL,
  status text DEFAULT 'requested'::text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  uploaded_by uuid
);
GRANT ALL ON public.venture_documents TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.venture_documents TO authenticated;
ALTER TABLE public.venture_documents ADD COLUMN IF NOT EXISTS application_id uuid;
ALTER TABLE public.venture_documents ADD COLUMN IF NOT EXISTS client_id uuid;
ALTER TABLE public.venture_documents ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.venture_documents ADD COLUMN IF NOT EXISTS doc_type text;
ALTER TABLE public.venture_documents ADD COLUMN IF NOT EXISTS file_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.venture_documents ADD COLUMN IF NOT EXISTS file_path text;
ALTER TABLE public.venture_documents ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.venture_documents ADD COLUMN IF NOT EXISTS requested_by uuid;
ALTER TABLE public.venture_documents ADD COLUMN IF NOT EXISTS review_note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.venture_documents ADD COLUMN IF NOT EXISTS status text DEFAULT 'requested'::text NOT NULL;
ALTER TABLE public.venture_documents ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.venture_documents ADD COLUMN IF NOT EXISTS uploaded_by uuid;
CREATE TABLE IF NOT EXISTS public.venture_jurors (
  active boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  name text DEFAULT ''::text NOT NULL,
  user_id uuid NOT NULL
);
GRANT ALL ON public.venture_jurors TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.venture_jurors TO authenticated;
ALTER TABLE public.venture_jurors ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.venture_jurors ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.venture_jurors ADD COLUMN IF NOT EXISTS name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.venture_jurors ADD COLUMN IF NOT EXISTS user_id uuid;
CREATE TABLE IF NOT EXISTS public.venture_orders (
  amount numeric,
  assigned_to uuid,
  client_id uuid NOT NULL,
  client_note text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  progress_note text DEFAULT ''::text NOT NULL,
  service_id uuid,
  status text DEFAULT 'requested'::text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.venture_orders TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.venture_orders TO authenticated;
ALTER TABLE public.venture_orders ADD COLUMN IF NOT EXISTS amount numeric;
ALTER TABLE public.venture_orders ADD COLUMN IF NOT EXISTS assigned_to uuid;
ALTER TABLE public.venture_orders ADD COLUMN IF NOT EXISTS client_id uuid;
ALTER TABLE public.venture_orders ADD COLUMN IF NOT EXISTS client_note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.venture_orders ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.venture_orders ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.venture_orders ADD COLUMN IF NOT EXISTS progress_note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.venture_orders ADD COLUMN IF NOT EXISTS service_id uuid;
ALTER TABLE public.venture_orders ADD COLUMN IF NOT EXISTS status text DEFAULT 'requested'::text NOT NULL;
ALTER TABLE public.venture_orders ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.venture_services (
  active boolean DEFAULT true NOT NULL,
  description text DEFAULT ''::text NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  name text NOT NULL,
  pillar text DEFAULT ''::text NOT NULL,
  position integer DEFAULT 0 NOT NULL,
  price_note text DEFAULT ''::text NOT NULL
);
GRANT ALL ON public.venture_services TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.venture_services TO authenticated;
ALTER TABLE public.venture_services ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.venture_services ADD COLUMN IF NOT EXISTS description text DEFAULT ''::text NOT NULL;
ALTER TABLE public.venture_services ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.venture_services ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.venture_services ADD COLUMN IF NOT EXISTS pillar text DEFAULT ''::text NOT NULL;
ALTER TABLE public.venture_services ADD COLUMN IF NOT EXISTS position integer DEFAULT 0 NOT NULL;
ALTER TABLE public.venture_services ADD COLUMN IF NOT EXISTS price_note text DEFAULT ''::text NOT NULL;
CREATE TABLE IF NOT EXISTS public.venture_tickets (
  body text DEFAULT ''::text NOT NULL,
  client_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  reply text DEFAULT ''::text NOT NULL,
  status text DEFAULT 'open'::text NOT NULL,
  subject text NOT NULL,
  topic text DEFAULT ''::text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.venture_tickets TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.venture_tickets TO authenticated;
ALTER TABLE public.venture_tickets ADD COLUMN IF NOT EXISTS body text DEFAULT ''::text NOT NULL;
ALTER TABLE public.venture_tickets ADD COLUMN IF NOT EXISTS client_id uuid;
ALTER TABLE public.venture_tickets ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.venture_tickets ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.venture_tickets ADD COLUMN IF NOT EXISTS reply text DEFAULT ''::text NOT NULL;
ALTER TABLE public.venture_tickets ADD COLUMN IF NOT EXISTS status text DEFAULT 'open'::text NOT NULL;
ALTER TABLE public.venture_tickets ADD COLUMN IF NOT EXISTS subject text;
ALTER TABLE public.venture_tickets ADD COLUMN IF NOT EXISTS topic text DEFAULT ''::text NOT NULL;
ALTER TABLE public.venture_tickets ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.visitor_form_links (
  id bigint NOT NULL,
  ip text NOT NULL,
  form text NOT NULL,
  reference text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.visitor_form_links TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.visitor_form_links TO authenticated;
ALTER TABLE public.visitor_form_links ADD COLUMN IF NOT EXISTS id bigint;
ALTER TABLE public.visitor_form_links ADD COLUMN IF NOT EXISTS ip text;
ALTER TABLE public.visitor_form_links ADD COLUMN IF NOT EXISTS form text;
ALTER TABLE public.visitor_form_links ADD COLUMN IF NOT EXISTS reference text;
ALTER TABLE public.visitor_form_links ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.volunteer_availability (
  volunteer_id uuid NOT NULL,
  status text DEFAULT 'available'::text NOT NULL,
  days text[] DEFAULT '{}'::text[] NOT NULL,
  hours text DEFAULT ''::text NOT NULL,
  note text DEFAULT ''::text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.volunteer_availability TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.volunteer_availability TO authenticated;
ALTER TABLE public.volunteer_availability ADD COLUMN IF NOT EXISTS volunteer_id uuid;
ALTER TABLE public.volunteer_availability ADD COLUMN IF NOT EXISTS status text DEFAULT 'available'::text NOT NULL;
ALTER TABLE public.volunteer_availability ADD COLUMN IF NOT EXISTS days text[] DEFAULT '{}'::text[] NOT NULL;
ALTER TABLE public.volunteer_availability ADD COLUMN IF NOT EXISTS hours text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteer_availability ADD COLUMN IF NOT EXISTS note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteer_availability ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.volunteer_commissions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  volunteer_id uuid NOT NULL,
  form_key text NOT NULL,
  source_id uuid NOT NULL,
  application_code text DEFAULT ''::text NOT NULL,
  fee_amount numeric(12,2) DEFAULT 0 NOT NULL,
  percent numeric(4,2) DEFAULT 0 NOT NULL,
  flat_amount numeric(10,2) DEFAULT 0 NOT NULL,
  amount numeric(12,2) NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  credited_at timestamp with time zone,
  reversed_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.volunteer_commissions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.volunteer_commissions TO authenticated;
ALTER TABLE public.volunteer_commissions ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.volunteer_commissions ADD COLUMN IF NOT EXISTS volunteer_id uuid;
ALTER TABLE public.volunteer_commissions ADD COLUMN IF NOT EXISTS form_key text;
ALTER TABLE public.volunteer_commissions ADD COLUMN IF NOT EXISTS source_id uuid;
ALTER TABLE public.volunteer_commissions ADD COLUMN IF NOT EXISTS application_code text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteer_commissions ADD COLUMN IF NOT EXISTS fee_amount numeric(12,2) DEFAULT 0 NOT NULL;
ALTER TABLE public.volunteer_commissions ADD COLUMN IF NOT EXISTS percent numeric(4,2) DEFAULT 0 NOT NULL;
ALTER TABLE public.volunteer_commissions ADD COLUMN IF NOT EXISTS flat_amount numeric(10,2) DEFAULT 0 NOT NULL;
ALTER TABLE public.volunteer_commissions ADD COLUMN IF NOT EXISTS amount numeric(12,2);
ALTER TABLE public.volunteer_commissions ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending'::text NOT NULL;
ALTER TABLE public.volunteer_commissions ADD COLUMN IF NOT EXISTS credited_at timestamp with time zone;
ALTER TABLE public.volunteer_commissions ADD COLUMN IF NOT EXISTS reversed_at timestamp with time zone;
ALTER TABLE public.volunteer_commissions ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.volunteer_commissions ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.volunteer_form_commissions (
  form_key text NOT NULL,
  label text NOT NULL,
  percent numeric(4,2) DEFAULT 10 NOT NULL,
  flat_amount numeric(10,2) DEFAULT 0 NOT NULL,
  active boolean DEFAULT true NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_by uuid
);
GRANT ALL ON public.volunteer_form_commissions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.volunteer_form_commissions TO authenticated;
ALTER TABLE public.volunteer_form_commissions ADD COLUMN IF NOT EXISTS form_key text;
ALTER TABLE public.volunteer_form_commissions ADD COLUMN IF NOT EXISTS label text;
ALTER TABLE public.volunteer_form_commissions ADD COLUMN IF NOT EXISTS percent numeric(4,2) DEFAULT 10 NOT NULL;
ALTER TABLE public.volunteer_form_commissions ADD COLUMN IF NOT EXISTS flat_amount numeric(10,2) DEFAULT 0 NOT NULL;
ALTER TABLE public.volunteer_form_commissions ADD COLUMN IF NOT EXISTS active boolean DEFAULT true NOT NULL;
ALTER TABLE public.volunteer_form_commissions ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.volunteer_form_commissions ADD COLUMN IF NOT EXISTS updated_by uuid;
CREATE TABLE IF NOT EXISTS public.volunteer_notices (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  volunteer_id uuid NOT NULL,
  sender_id uuid,
  kind text NOT NULL,
  title text NOT NULL,
  body text DEFAULT ''::text NOT NULL,
  read_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.volunteer_notices TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.volunteer_notices TO authenticated;
ALTER TABLE public.volunteer_notices ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.volunteer_notices ADD COLUMN IF NOT EXISTS volunteer_id uuid;
ALTER TABLE public.volunteer_notices ADD COLUMN IF NOT EXISTS sender_id uuid;
ALTER TABLE public.volunteer_notices ADD COLUMN IF NOT EXISTS kind text;
ALTER TABLE public.volunteer_notices ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.volunteer_notices ADD COLUMN IF NOT EXISTS body text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteer_notices ADD COLUMN IF NOT EXISTS read_at timestamp with time zone;
ALTER TABLE public.volunteer_notices ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.volunteer_opportunities (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  title text NOT NULL,
  description text DEFAULT ''::text NOT NULL,
  skills text[] DEFAULT '{}'::text[] NOT NULL,
  place text DEFAULT ''::text NOT NULL,
  mode text DEFAULT 'in_person'::text NOT NULL,
  starts_on date,
  ends_on date,
  days text[] DEFAULT '{}'::text[] NOT NULL,
  time_slot text DEFAULT ''::text NOT NULL,
  slots integer,
  status text DEFAULT 'open'::text NOT NULL,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.volunteer_opportunities TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.volunteer_opportunities TO authenticated;
ALTER TABLE public.volunteer_opportunities ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.volunteer_opportunities ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.volunteer_opportunities ADD COLUMN IF NOT EXISTS description text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteer_opportunities ADD COLUMN IF NOT EXISTS skills text[] DEFAULT '{}'::text[] NOT NULL;
ALTER TABLE public.volunteer_opportunities ADD COLUMN IF NOT EXISTS place text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteer_opportunities ADD COLUMN IF NOT EXISTS mode text DEFAULT 'in_person'::text NOT NULL;
ALTER TABLE public.volunteer_opportunities ADD COLUMN IF NOT EXISTS starts_on date;
ALTER TABLE public.volunteer_opportunities ADD COLUMN IF NOT EXISTS ends_on date;
ALTER TABLE public.volunteer_opportunities ADD COLUMN IF NOT EXISTS days text[] DEFAULT '{}'::text[] NOT NULL;
ALTER TABLE public.volunteer_opportunities ADD COLUMN IF NOT EXISTS time_slot text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteer_opportunities ADD COLUMN IF NOT EXISTS slots integer;
ALTER TABLE public.volunteer_opportunities ADD COLUMN IF NOT EXISTS status text DEFAULT 'open'::text NOT NULL;
ALTER TABLE public.volunteer_opportunities ADD COLUMN IF NOT EXISTS created_by uuid DEFAULT auth.uid();
ALTER TABLE public.volunteer_opportunities ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.volunteer_opportunities ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.volunteer_payout_details (
  volunteer_id uuid NOT NULL,
  upi_id text DEFAULT ''::text NOT NULL,
  account_holder text DEFAULT ''::text NOT NULL,
  account_number text DEFAULT ''::text NOT NULL,
  ifsc text DEFAULT ''::text NOT NULL,
  bank_name text DEFAULT ''::text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_by uuid
);
GRANT ALL ON public.volunteer_payout_details TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.volunteer_payout_details TO authenticated;
ALTER TABLE public.volunteer_payout_details ADD COLUMN IF NOT EXISTS volunteer_id uuid;
ALTER TABLE public.volunteer_payout_details ADD COLUMN IF NOT EXISTS upi_id text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteer_payout_details ADD COLUMN IF NOT EXISTS account_holder text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteer_payout_details ADD COLUMN IF NOT EXISTS account_number text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteer_payout_details ADD COLUMN IF NOT EXISTS ifsc text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteer_payout_details ADD COLUMN IF NOT EXISTS bank_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteer_payout_details ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.volunteer_payout_details ADD COLUMN IF NOT EXISTS updated_by uuid;
CREATE TABLE IF NOT EXISTS public.volunteer_reward_schemes (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  title text NOT NULL,
  description text DEFAULT ''::text NOT NULL,
  reward_type text DEFAULT 'cash'::text NOT NULL,
  reward text NOT NULL,
  reward_amount numeric(12,2) DEFAULT 0 NOT NULL,
  criteria text NOT NULL,
  criteria_target numeric(12,2) NOT NULL,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  badge text DEFAULT ''::text NOT NULL,
  banner_tone text DEFAULT 'gold'::text NOT NULL,
  audience text DEFAULT 'own'::text NOT NULL,
  status text DEFAULT 'active'::text NOT NULL,
  created_by uuid DEFAULT auth.uid() NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.volunteer_reward_schemes TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.volunteer_reward_schemes TO authenticated;
ALTER TABLE public.volunteer_reward_schemes ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.volunteer_reward_schemes ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.volunteer_reward_schemes ADD COLUMN IF NOT EXISTS description text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteer_reward_schemes ADD COLUMN IF NOT EXISTS reward_type text DEFAULT 'cash'::text NOT NULL;
ALTER TABLE public.volunteer_reward_schemes ADD COLUMN IF NOT EXISTS reward text;
ALTER TABLE public.volunteer_reward_schemes ADD COLUMN IF NOT EXISTS reward_amount numeric(12,2) DEFAULT 0 NOT NULL;
ALTER TABLE public.volunteer_reward_schemes ADD COLUMN IF NOT EXISTS criteria text;
ALTER TABLE public.volunteer_reward_schemes ADD COLUMN IF NOT EXISTS criteria_target numeric(12,2);
ALTER TABLE public.volunteer_reward_schemes ADD COLUMN IF NOT EXISTS starts_on date;
ALTER TABLE public.volunteer_reward_schemes ADD COLUMN IF NOT EXISTS ends_on date;
ALTER TABLE public.volunteer_reward_schemes ADD COLUMN IF NOT EXISTS badge text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteer_reward_schemes ADD COLUMN IF NOT EXISTS banner_tone text DEFAULT 'gold'::text NOT NULL;
ALTER TABLE public.volunteer_reward_schemes ADD COLUMN IF NOT EXISTS audience text DEFAULT 'own'::text NOT NULL;
ALTER TABLE public.volunteer_reward_schemes ADD COLUMN IF NOT EXISTS status text DEFAULT 'active'::text NOT NULL;
ALTER TABLE public.volunteer_reward_schemes ADD COLUMN IF NOT EXISTS created_by uuid DEFAULT auth.uid() NOT NULL;
ALTER TABLE public.volunteer_reward_schemes ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.volunteer_reward_schemes ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.volunteer_settings (
  id boolean DEFAULT true NOT NULL,
  max_percent numeric(4,2) DEFAULT 10 NOT NULL,
  min_withdrawal integer DEFAULT 3000 NOT NULL,
  payout_note text DEFAULT ''::text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_by uuid
);
GRANT ALL ON public.volunteer_settings TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.volunteer_settings TO authenticated;
ALTER TABLE public.volunteer_settings ADD COLUMN IF NOT EXISTS id boolean DEFAULT true NOT NULL;
ALTER TABLE public.volunteer_settings ADD COLUMN IF NOT EXISTS max_percent numeric(4,2) DEFAULT 10 NOT NULL;
ALTER TABLE public.volunteer_settings ADD COLUMN IF NOT EXISTS min_withdrawal integer DEFAULT 3000 NOT NULL;
ALTER TABLE public.volunteer_settings ADD COLUMN IF NOT EXISTS payout_note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteer_settings ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.volunteer_settings ADD COLUMN IF NOT EXISTS updated_by uuid;
CREATE TABLE IF NOT EXISTS public.volunteer_ticket_messages (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  ticket_id uuid NOT NULL,
  author_id uuid NOT NULL,
  author_role text NOT NULL,
  body text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.volunteer_ticket_messages TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.volunteer_ticket_messages TO authenticated;
ALTER TABLE public.volunteer_ticket_messages ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.volunteer_ticket_messages ADD COLUMN IF NOT EXISTS ticket_id uuid;
ALTER TABLE public.volunteer_ticket_messages ADD COLUMN IF NOT EXISTS author_id uuid;
ALTER TABLE public.volunteer_ticket_messages ADD COLUMN IF NOT EXISTS author_role text;
ALTER TABLE public.volunteer_ticket_messages ADD COLUMN IF NOT EXISTS body text;
ALTER TABLE public.volunteer_ticket_messages ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.volunteer_tickets (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  ticket_number text NOT NULL,
  volunteer_id uuid NOT NULL,
  category text NOT NULL,
  subject text NOT NULL,
  status text DEFAULT 'open'::text NOT NULL,
  escalated boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.volunteer_tickets TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.volunteer_tickets TO authenticated;
ALTER TABLE public.volunteer_tickets ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.volunteer_tickets ADD COLUMN IF NOT EXISTS ticket_number text;
ALTER TABLE public.volunteer_tickets ADD COLUMN IF NOT EXISTS volunteer_id uuid;
ALTER TABLE public.volunteer_tickets ADD COLUMN IF NOT EXISTS category text;
ALTER TABLE public.volunteer_tickets ADD COLUMN IF NOT EXISTS subject text;
ALTER TABLE public.volunteer_tickets ADD COLUMN IF NOT EXISTS status text DEFAULT 'open'::text NOT NULL;
ALTER TABLE public.volunteer_tickets ADD COLUMN IF NOT EXISTS escalated boolean DEFAULT false NOT NULL;
ALTER TABLE public.volunteer_tickets ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.volunteer_tickets ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.volunteer_verify_codes (
  code_hash text NOT NULL,
  set_by uuid,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  volunteer_id uuid NOT NULL
);
GRANT ALL ON public.volunteer_verify_codes TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.volunteer_verify_codes TO authenticated;
ALTER TABLE public.volunteer_verify_codes ADD COLUMN IF NOT EXISTS code_hash text;
ALTER TABLE public.volunteer_verify_codes ADD COLUMN IF NOT EXISTS set_by uuid;
ALTER TABLE public.volunteer_verify_codes ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.volunteer_verify_codes ADD COLUMN IF NOT EXISTS volunteer_id uuid;
CREATE TABLE IF NOT EXISTS public.volunteer_withdrawals (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  request_number text NOT NULL,
  volunteer_id uuid NOT NULL,
  amount numeric(12,2) NOT NULL,
  method text NOT NULL,
  payout_masked text DEFAULT ''::text NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  transaction_id text DEFAULT ''::text NOT NULL,
  rejection_reason text DEFAULT ''::text NOT NULL,
  escalated_at timestamp with time zone,
  escalation_note text DEFAULT ''::text NOT NULL,
  requested_at timestamp with time zone DEFAULT now() NOT NULL,
  processed_at timestamp with time zone,
  paid_at timestamp with time zone,
  updated_by uuid,
  proof_path text,
  verified_at timestamp with time zone,
  verified_by uuid
);
GRANT ALL ON public.volunteer_withdrawals TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.volunteer_withdrawals TO authenticated;
ALTER TABLE public.volunteer_withdrawals ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.volunteer_withdrawals ADD COLUMN IF NOT EXISTS request_number text;
ALTER TABLE public.volunteer_withdrawals ADD COLUMN IF NOT EXISTS volunteer_id uuid;
ALTER TABLE public.volunteer_withdrawals ADD COLUMN IF NOT EXISTS amount numeric(12,2);
ALTER TABLE public.volunteer_withdrawals ADD COLUMN IF NOT EXISTS method text;
ALTER TABLE public.volunteer_withdrawals ADD COLUMN IF NOT EXISTS payout_masked text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteer_withdrawals ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending'::text NOT NULL;
ALTER TABLE public.volunteer_withdrawals ADD COLUMN IF NOT EXISTS transaction_id text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteer_withdrawals ADD COLUMN IF NOT EXISTS rejection_reason text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteer_withdrawals ADD COLUMN IF NOT EXISTS escalated_at timestamp with time zone;
ALTER TABLE public.volunteer_withdrawals ADD COLUMN IF NOT EXISTS escalation_note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteer_withdrawals ADD COLUMN IF NOT EXISTS requested_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.volunteer_withdrawals ADD COLUMN IF NOT EXISTS processed_at timestamp with time zone;
ALTER TABLE public.volunteer_withdrawals ADD COLUMN IF NOT EXISTS paid_at timestamp with time zone;
ALTER TABLE public.volunteer_withdrawals ADD COLUMN IF NOT EXISTS updated_by uuid;
ALTER TABLE public.volunteer_withdrawals ADD COLUMN IF NOT EXISTS proof_path text;
ALTER TABLE public.volunteer_withdrawals ADD COLUMN IF NOT EXISTS verified_at timestamp with time zone;
ALTER TABLE public.volunteer_withdrawals ADD COLUMN IF NOT EXISTS verified_by uuid;
CREATE TABLE IF NOT EXISTS public.volunteers (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  volunteer_code text NOT NULL,
  referral_code text DEFAULT ('V'::text || upper(substr(md5((gen_random_uuid())::text), 1, 7))) NOT NULL,
  employee_id uuid NOT NULL,
  user_id uuid,
  full_name text NOT NULL,
  mobile text NOT NULL,
  email text NOT NULL,
  date_of_birth date,
  gender text DEFAULT ''::text NOT NULL,
  address text DEFAULT ''::text NOT NULL,
  state text DEFAULT ''::text NOT NULL,
  district text DEFAULT ''::text NOT NULL,
  qualification text DEFAULT ''::text NOT NULL,
  photo_path text,
  status text DEFAULT 'active'::text NOT NULL,
  kyc_status text DEFAULT 'pending'::text NOT NULL,
  kyc_note text DEFAULT ''::text NOT NULL,
  commission_percent numeric(4,2),
  monthly_target integer DEFAULT 0 NOT NULL,
  payout_method text,
  payout_masked text DEFAULT ''::text NOT NULL,
  activated_at timestamp with time zone,
  last_login_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  public_listing boolean DEFAULT false NOT NULL,
  incentive_mode text DEFAULT 'commission'::text NOT NULL,
  fixed_incentive numeric(12,2) DEFAULT 0 NOT NULL,
  revenue_target numeric(12,2) DEFAULT 0 NOT NULL,
  card_token text DEFAULT replace((gen_random_uuid())::text, '-'::text, ''::text) NOT NULL
);
GRANT ALL ON public.volunteers TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.volunteers TO authenticated;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS volunteer_code text;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS referral_code text DEFAULT ('V'::text || upper(substr(md5((gen_random_uuid())::text), 1, 7))) NOT NULL;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS employee_id uuid;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS full_name text;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS mobile text;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS date_of_birth date;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS gender text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS address text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS state text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS district text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS qualification text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS photo_path text;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS status text DEFAULT 'active'::text NOT NULL;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS kyc_status text DEFAULT 'pending'::text NOT NULL;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS kyc_note text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS commission_percent numeric(4,2);
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS monthly_target integer DEFAULT 0 NOT NULL;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS payout_method text;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS payout_masked text DEFAULT ''::text NOT NULL;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS activated_at timestamp with time zone;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS last_login_at timestamp with time zone;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS public_listing boolean DEFAULT false NOT NULL;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS incentive_mode text DEFAULT 'commission'::text NOT NULL;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS fixed_incentive numeric(12,2) DEFAULT 0 NOT NULL;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS revenue_target numeric(12,2) DEFAULT 0 NOT NULL;
ALTER TABLE public.volunteers ADD COLUMN IF NOT EXISTS card_token text DEFAULT replace((gen_random_uuid())::text, '-'::text, ''::text) NOT NULL;
CREATE TABLE IF NOT EXISTS public.web_push_keys (
  id smallint DEFAULT 1 NOT NULL,
  public_key text NOT NULL,
  private_cipher text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.web_push_keys TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.web_push_keys TO authenticated;
ALTER TABLE public.web_push_keys ADD COLUMN IF NOT EXISTS id smallint DEFAULT 1 NOT NULL;
ALTER TABLE public.web_push_keys ADD COLUMN IF NOT EXISTS public_key text;
ALTER TABLE public.web_push_keys ADD COLUMN IF NOT EXISTS private_cipher text;
ALTER TABLE public.web_push_keys ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.whatsapp_outbox (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  lead_id uuid NOT NULL,
  customer_id uuid,
  source text DEFAULT ''::text NOT NULL,
  phone text DEFAULT ''::text NOT NULL,
  full_name text DEFAULT ''::text NOT NULL,
  reference text DEFAULT ''::text NOT NULL,
  kind text DEFAULT 'welcome'::text NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  provider text,
  provider_message_id text,
  attempts integer DEFAULT 0 NOT NULL,
  next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
  error text,
  status_times jsonb DEFAULT '{}'::jsonb NOT NULL,
  sent_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.whatsapp_outbox TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.whatsapp_outbox TO authenticated;
ALTER TABLE public.whatsapp_outbox ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.whatsapp_outbox ADD COLUMN IF NOT EXISTS lead_id uuid;
ALTER TABLE public.whatsapp_outbox ADD COLUMN IF NOT EXISTS customer_id uuid;
ALTER TABLE public.whatsapp_outbox ADD COLUMN IF NOT EXISTS source text DEFAULT ''::text NOT NULL;
ALTER TABLE public.whatsapp_outbox ADD COLUMN IF NOT EXISTS phone text DEFAULT ''::text NOT NULL;
ALTER TABLE public.whatsapp_outbox ADD COLUMN IF NOT EXISTS full_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.whatsapp_outbox ADD COLUMN IF NOT EXISTS reference text DEFAULT ''::text NOT NULL;
ALTER TABLE public.whatsapp_outbox ADD COLUMN IF NOT EXISTS kind text DEFAULT 'welcome'::text NOT NULL;
ALTER TABLE public.whatsapp_outbox ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending'::text NOT NULL;
ALTER TABLE public.whatsapp_outbox ADD COLUMN IF NOT EXISTS provider text;
ALTER TABLE public.whatsapp_outbox ADD COLUMN IF NOT EXISTS provider_message_id text;
ALTER TABLE public.whatsapp_outbox ADD COLUMN IF NOT EXISTS attempts integer DEFAULT 0 NOT NULL;
ALTER TABLE public.whatsapp_outbox ADD COLUMN IF NOT EXISTS next_attempt_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.whatsapp_outbox ADD COLUMN IF NOT EXISTS error text;
ALTER TABLE public.whatsapp_outbox ADD COLUMN IF NOT EXISTS status_times jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.whatsapp_outbox ADD COLUMN IF NOT EXISTS sent_by uuid;
ALTER TABLE public.whatsapp_outbox ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.whatsapp_outbox ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.whatsapp_webhook_events (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  delivery_id text NOT NULL,
  event text NOT NULL,
  payload jsonb NOT NULL,
  received_at timestamp with time zone DEFAULT now() NOT NULL,
  processed_at timestamp with time zone,
  processing_error text,
  attempts integer DEFAULT 0 NOT NULL
);
GRANT ALL ON public.whatsapp_webhook_events TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.whatsapp_webhook_events TO authenticated;
ALTER TABLE public.whatsapp_webhook_events ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.whatsapp_webhook_events ADD COLUMN IF NOT EXISTS delivery_id text;
ALTER TABLE public.whatsapp_webhook_events ADD COLUMN IF NOT EXISTS event text;
ALTER TABLE public.whatsapp_webhook_events ADD COLUMN IF NOT EXISTS payload jsonb;
ALTER TABLE public.whatsapp_webhook_events ADD COLUMN IF NOT EXISTS received_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.whatsapp_webhook_events ADD COLUMN IF NOT EXISTS processed_at timestamp with time zone;
ALTER TABLE public.whatsapp_webhook_events ADD COLUMN IF NOT EXISTS processing_error text;
ALTER TABLE public.whatsapp_webhook_events ADD COLUMN IF NOT EXISTS attempts integer DEFAULT 0 NOT NULL;
CREATE TABLE IF NOT EXISTS public.work_request_counters (
  last_serial integer DEFAULT 0 NOT NULL,
  period text NOT NULL
);
GRANT ALL ON public.work_request_counters TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.work_request_counters TO authenticated;
ALTER TABLE public.work_request_counters ADD COLUMN IF NOT EXISTS last_serial integer DEFAULT 0 NOT NULL;
ALTER TABLE public.work_request_counters ADD COLUMN IF NOT EXISTS period text;
CREATE TABLE IF NOT EXISTS public.young_innovators_registrations (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  application_code text DEFAULT ''::text NOT NULL,
  student_name text NOT NULL,
  school_class integer NOT NULL,
  city text NOT NULL,
  guardian_name text NOT NULL,
  guardian_email text NOT NULL,
  guardian_phone text NOT NULL,
  idea_title text NOT NULL,
  idea text NOT NULL,
  guardian_consent boolean NOT NULL,
  consent_at timestamp with time zone DEFAULT now() NOT NULL,
  fee_amount integer NOT NULL,
  gst_percent integer DEFAULT 18 NOT NULL,
  status text DEFAULT 'new'::text NOT NULL,
  submission_status text DEFAULT 'lead'::text NOT NULL,
  submitted_at timestamp with time zone,
  coordinator_code text,
  coordinator_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.young_innovators_registrations TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.young_innovators_registrations TO authenticated;
ALTER TABLE public.young_innovators_registrations ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.young_innovators_registrations ADD COLUMN IF NOT EXISTS application_code text DEFAULT ''::text NOT NULL;
ALTER TABLE public.young_innovators_registrations ADD COLUMN IF NOT EXISTS student_name text;
ALTER TABLE public.young_innovators_registrations ADD COLUMN IF NOT EXISTS school_class integer;
ALTER TABLE public.young_innovators_registrations ADD COLUMN IF NOT EXISTS city text;
ALTER TABLE public.young_innovators_registrations ADD COLUMN IF NOT EXISTS guardian_name text;
ALTER TABLE public.young_innovators_registrations ADD COLUMN IF NOT EXISTS guardian_email text;
ALTER TABLE public.young_innovators_registrations ADD COLUMN IF NOT EXISTS guardian_phone text;
ALTER TABLE public.young_innovators_registrations ADD COLUMN IF NOT EXISTS idea_title text;
ALTER TABLE public.young_innovators_registrations ADD COLUMN IF NOT EXISTS idea text;
ALTER TABLE public.young_innovators_registrations ADD COLUMN IF NOT EXISTS guardian_consent boolean;
ALTER TABLE public.young_innovators_registrations ADD COLUMN IF NOT EXISTS consent_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.young_innovators_registrations ADD COLUMN IF NOT EXISTS fee_amount integer;
ALTER TABLE public.young_innovators_registrations ADD COLUMN IF NOT EXISTS gst_percent integer DEFAULT 18 NOT NULL;
ALTER TABLE public.young_innovators_registrations ADD COLUMN IF NOT EXISTS status text DEFAULT 'new'::text NOT NULL;
ALTER TABLE public.young_innovators_registrations ADD COLUMN IF NOT EXISTS submission_status text DEFAULT 'lead'::text NOT NULL;
ALTER TABLE public.young_innovators_registrations ADD COLUMN IF NOT EXISTS submitted_at timestamp with time zone;
ALTER TABLE public.young_innovators_registrations ADD COLUMN IF NOT EXISTS coordinator_code text;
ALTER TABLE public.young_innovators_registrations ADD COLUMN IF NOT EXISTS coordinator_id uuid;
ALTER TABLE public.young_innovators_registrations ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.zoho_invoices (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  zoho_id text NOT NULL,
  invoice_number text DEFAULT ''::text NOT NULL,
  customer_name text DEFAULT ''::text NOT NULL,
  invoice_date date,
  due_date date,
  total numeric(18,2) DEFAULT 0 NOT NULL,
  balance numeric(18,2) DEFAULT 0 NOT NULL,
  status text DEFAULT ''::text NOT NULL,
  currency text DEFAULT 'INR'::text NOT NULL,
  synced_at timestamp with time zone DEFAULT now() NOT NULL
);
GRANT ALL ON public.zoho_invoices TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.zoho_invoices TO authenticated;
ALTER TABLE public.zoho_invoices ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.zoho_invoices ADD COLUMN IF NOT EXISTS zoho_id text;
ALTER TABLE public.zoho_invoices ADD COLUMN IF NOT EXISTS invoice_number text DEFAULT ''::text NOT NULL;
ALTER TABLE public.zoho_invoices ADD COLUMN IF NOT EXISTS customer_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.zoho_invoices ADD COLUMN IF NOT EXISTS invoice_date date;
ALTER TABLE public.zoho_invoices ADD COLUMN IF NOT EXISTS due_date date;
ALTER TABLE public.zoho_invoices ADD COLUMN IF NOT EXISTS total numeric(18,2) DEFAULT 0 NOT NULL;
ALTER TABLE public.zoho_invoices ADD COLUMN IF NOT EXISTS balance numeric(18,2) DEFAULT 0 NOT NULL;
ALTER TABLE public.zoho_invoices ADD COLUMN IF NOT EXISTS status text DEFAULT ''::text NOT NULL;
ALTER TABLE public.zoho_invoices ADD COLUMN IF NOT EXISTS currency text DEFAULT 'INR'::text NOT NULL;
ALTER TABLE public.zoho_invoices ADD COLUMN IF NOT EXISTS synced_at timestamp with time zone DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS public.zoho_payment_events (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  payment_id text NOT NULL,
  reference text DEFAULT ''::text NOT NULL,
  utr text DEFAULT ''::text NOT NULL,
  amount_paise bigint NOT NULL,
  email text DEFAULT ''::text NOT NULL,
  phone text DEFAULT ''::text NOT NULL,
  payer_name text DEFAULT ''::text NOT NULL,
  paid_at text DEFAULT ''::text NOT NULL,
  payload jsonb DEFAULT '{}'::jsonb NOT NULL,
  received_at timestamp with time zone DEFAULT now() NOT NULL,
  claimed_at timestamp with time zone,
  claimed_for text
);
GRANT ALL ON public.zoho_payment_events TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.zoho_payment_events TO authenticated;
ALTER TABLE public.zoho_payment_events ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid() NOT NULL;
ALTER TABLE public.zoho_payment_events ADD COLUMN IF NOT EXISTS payment_id text;
ALTER TABLE public.zoho_payment_events ADD COLUMN IF NOT EXISTS reference text DEFAULT ''::text NOT NULL;
ALTER TABLE public.zoho_payment_events ADD COLUMN IF NOT EXISTS utr text DEFAULT ''::text NOT NULL;
ALTER TABLE public.zoho_payment_events ADD COLUMN IF NOT EXISTS amount_paise bigint;
ALTER TABLE public.zoho_payment_events ADD COLUMN IF NOT EXISTS email text DEFAULT ''::text NOT NULL;
ALTER TABLE public.zoho_payment_events ADD COLUMN IF NOT EXISTS phone text DEFAULT ''::text NOT NULL;
ALTER TABLE public.zoho_payment_events ADD COLUMN IF NOT EXISTS payer_name text DEFAULT ''::text NOT NULL;
ALTER TABLE public.zoho_payment_events ADD COLUMN IF NOT EXISTS paid_at text DEFAULT ''::text NOT NULL;
ALTER TABLE public.zoho_payment_events ADD COLUMN IF NOT EXISTS payload jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE public.zoho_payment_events ADD COLUMN IF NOT EXISTS received_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE public.zoho_payment_events ADD COLUMN IF NOT EXISTS claimed_at timestamp with time zone;
ALTER TABLE public.zoho_payment_events ADD COLUMN IF NOT EXISTS claimed_for text;

COMMIT;
