-- 24 Nov 2026: new paid-programme form leads with no referral owner are shared turn by turn among active BDEs
-- (owner chose BDE only). Contact/service enquiries and Mentor/Investor/Startup/Business registrations still go to
-- Support first. Admin can switch it off in Global settings → CRM; then leads wait in Claim unassigned leads as before.
-- Rules mirrored in tested src/lib/crm/auto-share.ts. Safe to run more than once; no data is changed or deleted.
BEGIN;
INSERT INTO public.global_settings(key, category, label, description, value, is_public)
VALUES ('crm_auto_lead_sharing', 'CRM', 'Share new form leads automatically',
  'New Scholarship, Funding Programme, Prototype Funding, Young Innovators and Foundation leads without a referral code go to active BDEs one by one. Off: they wait in Claim unassigned leads.',
  'true'::jsonb, false)
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.crm_auto_share_eligible(_source text, _source_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT _source IN ('education','foundation','young_innovators','programme')
  OR (_source = 'registration' AND EXISTS (SELECT 1 FROM public.registration_applications r WHERE r.id = _source_id AND r.category::text IN ('funding','prototype')))
$function$;
REVOKE ALL ON FUNCTION public.crm_auto_share_eligible(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_auto_share_eligible(text, uuid) TO service_role;

-- BEFORE INSERT: pick the owner so the usual "New lead assigned" alert, welcome messages and payment rules see it.
CREATE OR REPLACE FUNCTION public.crm_auto_share_pick()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE target uuid; enabled boolean;
BEGIN
 IF NEW.owner_id IS NOT NULL OR NEW.support_intake_pending THEN RETURN NEW; END IF;
 SELECT (value #>> '{}') = 'true' INTO enabled FROM public.global_settings WHERE key = 'crm_auto_lead_sharing';
 IF NOT coalesce(enabled, false) OR NOT public.crm_auto_share_eligible(NEW.source, NEW.source_id) THEN RETURN NEW; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('crm_auto_lead_sharing', 0));
 SELECT m.user_id INTO target FROM public.crm_memberships m
   LEFT JOIN public.crm_lead_assignments a ON a.to_owner = m.user_id AND a.reason LIKE 'Auto lead sharing:%'
  WHERE m.active AND m.role = 'BDE' AND public.support_sales_eligible(m.user_id)
  GROUP BY m.user_id ORDER BY max(a.created_at) NULLS FIRST, m.user_id LIMIT 1;
 IF target IS NULL THEN RETURN NEW; END IF;
 NEW.owner_id := target;
 PERFORM set_config('riloyd.auto_shared_lead', NEW.id::text, true);
 RETURN NEW;
EXCEPTION WHEN others THEN
 RAISE WARNING 'Auto lead sharing skipped: %', SQLERRM; RETURN NEW;  -- never block a form submission
END $function$;

-- AFTER INSERT: log the turn (the rotation reads these rows) and give the customer record the same owner.
CREATE OR REPLACE FUNCTION public.crm_auto_share_log()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
 IF NEW.owner_id IS NULL OR coalesce(current_setting('riloyd.auto_shared_lead', true), '') <> NEW.id::text THEN RETURN NEW; END IF;
 INSERT INTO public.crm_lead_assignments(lead_id, from_owner, to_owner, changed_by, reason)
 VALUES (NEW.id, NULL, NEW.owner_id, NULL, 'Auto lead sharing: new ' || coalesce(NEW.source, 'form') || ' lead');
 UPDATE public.crm_customers SET owner_id = NEW.owner_id WHERE id = NEW.customer_id AND owner_id IS NULL;
 RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION public.crm_auto_share_pick() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.crm_auto_share_log() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_auto_share_pick() TO service_role;
GRANT EXECUTE ON FUNCTION public.crm_auto_share_log() TO service_role;

DROP TRIGGER IF EXISTS crm_leads_auto_share ON public.crm_leads;
CREATE TRIGGER crm_leads_auto_share BEFORE INSERT ON public.crm_leads FOR EACH ROW EXECUTE FUNCTION public.crm_auto_share_pick();
DROP TRIGGER IF EXISTS crm_leads_auto_share_log ON public.crm_leads;
CREATE TRIGGER crm_leads_auto_share_log AFTER INSERT ON public.crm_leads FOR EACH ROW EXECUTE FUNCTION public.crm_auto_share_log();
COMMIT;
