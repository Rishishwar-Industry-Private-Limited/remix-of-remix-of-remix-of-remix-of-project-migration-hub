-- RILOYD update 19 Nov 2026 · PART 3 of 3 — role-wise leaderboard
-- Run Part 1, then Part 2, then Part 3 in the SQL Editor (one at a time). Safe to run again; deletes no data.

-- RILOYD · Role-wise leaderboard (19 Nov 2026)
-- BDM sees every BDM, ASM every ASM, SM every SM, SSM every SSM — plus the people in their OWN team (down-line).
-- Nobody sees another person's team members. Admin may open the board of any of the four roles.
-- Money = verified collection of the month (rejected/unverified never count).
-- Safe to run more than once. Adds one function only: no table, column or row is changed or removed.

BEGIN;

DROP FUNCTION IF EXISTS public.crm_role_leaderboard(date, text);
CREATE FUNCTION public.crm_role_leaderboard(_month date, _role text DEFAULT NULL)
RETURNS TABLE(board text, board_role text, user_id uuid, full_name text, role text, rank bigint,
              own_verified numeric, team_verified numeric, won_deals bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE
  _me uuid := auth.uid();
  _admin boolean;
  _my_role text;
  _r text;
  _mine uuid[] := '{}'::uuid[];
BEGIN
  IF _me IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  _admin := public.has_role(_me, 'admin');
  SELECT m.role::text INTO _my_role FROM public.crm_memberships m WHERE m.user_id = _me AND m.active LIMIT 1;
  IF _admin THEN
    _r := CASE WHEN _role IN ('BDM','ASM','SM','SSM') THEN _role ELSE 'BDM' END;
  ELSIF _my_role IN ('BDM','ASM','SM','SSM') THEN
    _r := _my_role;                       -- a non-admin always gets their own role's board
    _mine := public.crm_downline(_me);    -- and only their own team
  ELSE
    RAISE EXCEPTION 'This leaderboard is for BDM, ASM, SM and SSM only';
  END IF;

  RETURN QUERY
  WITH own AS (
    SELECT m.user_id uid, m.role::text r,
      (SELECT coalesce(sum(c.amount), 0) FROM public.crm_collections c
        WHERE c.owner_id = m.user_id AND c.status = 'verified'
          AND date_trunc('month', c.collected_on) = date_trunc('month', _month)) v,
      (SELECT count(*) FROM public.crm_leads l
        WHERE l.owner_id = m.user_id AND l.stage = 'won'
          AND date_trunc('month', l.updated_at) = date_trunc('month', _month)) w
    FROM public.crm_memberships m
    WHERE m.active AND (m.role::text = _r OR m.user_id = ANY(_mine))
  ),
  peers AS (
    SELECT o.uid, o.r, o.v, o.w,
      o.v + (SELECT coalesce(sum(c.amount), 0) FROM public.crm_collections c
              WHERE c.owner_id = ANY(public.crm_downline(o.uid)) AND c.status = 'verified'
                AND date_trunc('month', c.collected_on) = date_trunc('month', _month)) t
    FROM own o WHERE o.r = _r
  ),
  team AS (
    SELECT o.uid, o.r, o.v, o.w FROM own o WHERE o.uid = ANY(_mine)
  )
  SELECT 'peers'::text, _r, p.uid, public.person_name(p.uid), p.r,
         rank() OVER (ORDER BY p.t DESC, p.v DESC, p.w DESC), p.v, p.t, p.w
  FROM peers p
  UNION ALL
  SELECT 'team'::text, _r, t.uid, public.person_name(t.uid), t.r,
         rank() OVER (ORDER BY t.v DESC, t.w DESC), t.v, NULL::numeric, t.w
  FROM team t;
END $fn$;

REVOKE ALL ON FUNCTION public.crm_role_leaderboard(date, text) FROM PUBLIC;
DO $g$ BEGIN
  EXECUTE 'REVOKE ALL ON FUNCTION public.crm_role_leaderboard(date, text) FROM anon';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.crm_role_leaderboard(date, text) TO authenticated, service_role';
EXCEPTION WHEN undefined_object THEN NULL; END $g$;

COMMIT;
