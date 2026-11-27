DROP POLICY IF EXISTS "Signed-in staff read sales salary rules" ON public.crm_salary_rules;
CREATE POLICY "Sales, HR and admins read sales salary rules"
ON public.crm_salary_rules
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.hr_staff()
  OR public.crm_role() IS NOT NULL
);