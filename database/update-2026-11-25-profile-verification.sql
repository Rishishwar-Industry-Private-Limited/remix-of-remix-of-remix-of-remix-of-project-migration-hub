-- Additive verification states; no existing profile is silently certified.
BEGIN;
ALTER TABLE public.people_profiles ADD COLUMN IF NOT EXISTS verification_status text NOT NULL DEFAULT 'non_verified';
ALTER TABLE public.people_profiles ADD COLUMN IF NOT EXISTS verification_by uuid REFERENCES auth.users(id);
ALTER TABLE public.people_profiles ADD COLUMN IF NOT EXISTS verification_at timestamptz;
CREATE TABLE IF NOT EXISTS public.profile_verification_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),profile_id uuid NOT NULL REFERENCES public.people_profiles(id),actor uuid NOT NULL REFERENCES auth.users(id),old_status text NOT NULL,new_status text NOT NULL CHECK(new_status IN ('verified','non_verified','riloyd_approved')),created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.profile_verification_events TO authenticated;
GRANT ALL ON public.profile_verification_events TO service_role;
ALTER TABLE public.profile_verification_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pve_admin_read ON public.profile_verification_events;
CREATE POLICY pve_admin_read ON public.profile_verification_events FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND role::text='admin'));
CREATE OR REPLACE FUNCTION public.set_profile_verification(_id uuid,_status text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE prev text;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND role::text='admin') THEN RAISE EXCEPTION 'Admin required'; END IF;
 IF _status NOT IN ('verified','non_verified','riloyd_approved') OR _status IS NULL THEN RAISE EXCEPTION 'Invalid verification category'; END IF;
 SELECT verification_status INTO prev FROM public.people_profiles WHERE id=_id AND person_group IN ('mentors','startups','investors') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Mentor, startup or investor profile required'; END IF;
 UPDATE public.people_profiles SET verification_status=_status,verification_by=auth.uid(),verification_at=now() WHERE id=_id;
 INSERT INTO public.profile_verification_events(profile_id,actor,old_status,new_status) VALUES(_id,auth.uid(),prev,_status);
END $$;
REVOKE ALL ON FUNCTION public.set_profile_verification(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_profile_verification(uuid,text) TO authenticated,service_role;
-- Existing people_profiles policies permit only admin profile updates; retain those policies.
COMMIT;
