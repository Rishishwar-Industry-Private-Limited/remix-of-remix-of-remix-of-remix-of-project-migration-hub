-- RILOYD update 19 Nov 2026 · PART 4 — verified payments on unassigned leads (Admin company total)
-- Run after Parts 1–3. Adds one read-only function; changes no table, column or row. Safe to run again.
BEGIN;
CREATE OR REPLACE FUNCTION public.crm_unassigned_verified_payments()
RETURNS TABLE(source text, record_id uuid, lead_id uuid, lead_title text, payer text, reference text, amount numeric, paid_on date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  WITH pay AS (
    SELECT 'education'::text AS source, e.id AS record_id, e.id AS link_id, coalesce(e.student_name, '') AS payer, coalesce(e.payment_reference, '') AS reference,
           coalesce(e.registration_fee, 0)::numeric AS amount, ((coalesce(e.payment_reference_at, e.created_at)) AT TIME ZONE 'Asia/Kolkata')::date AS paid_on
    FROM public.education_support_registrations e WHERE e.payment_status = 'paid'
    UNION ALL
    SELECT 'programme'::text, p.id, p.application_id, coalesce(p.payer_name, ''), coalesce(p.provider_reference, ''),
           round(p.amount_paise / 100.0, 2), ((coalesce(p.paid_at, p.created_at)) AT TIME ZONE 'Asia/Kolkata')::date
    FROM public.programme_payments p WHERE p.status = 'paid'
  )
  SELECT pay.source, pay.record_id, l.id, coalesce(l.title, ''), pay.payer, pay.reference, pay.amount, pay.paid_on
  FROM pay
  LEFT JOIN LATERAL (
    SELECT ld.id, ld.title FROM public.crm_leads ld
    WHERE pay.link_id IS NOT NULL AND ld.source_id = pay.link_id
      AND ((pay.source = 'education' AND ld.source = 'education') OR (pay.source = 'programme' AND ld.source <> 'education'))
    ORDER BY ld.created_at LIMIT 1
  ) l ON true
  WHERE pay.amount > 0
    AND NOT EXISTS (SELECT 1 FROM public.crm_collections c WHERE c.form_source = pay.source AND c.form_record_id = pay.record_id)
    AND NOT EXISTS (SELECT 1 FROM public.volunteer_commissions vc WHERE vc.status <> 'reversed' AND vc.source_id = pay.link_id)
    AND NOT EXISTS (SELECT 1 FROM public.crm_leads ld WHERE pay.link_id IS NOT NULL AND ld.source_id = pay.link_id AND ld.owner_id IS NOT NULL
                    AND ((pay.source = 'education' AND ld.source = 'education') OR (pay.source = 'programme' AND ld.source <> 'education')))
$function$;
REVOKE ALL ON FUNCTION public.crm_unassigned_verified_payments() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_unassigned_verified_payments() TO service_role;
COMMIT;
