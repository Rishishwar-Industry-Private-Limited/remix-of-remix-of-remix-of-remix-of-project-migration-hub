-- Sales "My contacts": each person's own contact book with their own categories, plus categories on their lead contacts.
-- Private to the person who made them (owner = the signed-in user). Only adds; never removes data.
BEGIN;

CREATE TABLE IF NOT EXISTS public.crm_contact_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 40),
  color text NOT NULL DEFAULT 'blue' CHECK (color IN ('blue', 'green', 'orange', 'red', 'purple', 'grey')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_contact_categories_owner_name ON public.crm_contact_categories(owner_id, lower(btrim(name)));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_contact_categories TO authenticated;
GRANT ALL ON public.crm_contact_categories TO service_role;
ALTER TABLE public.crm_contact_categories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own contact categories" ON public.crm_contact_categories;
CREATE POLICY "Own contact categories" ON public.crm_contact_categories FOR ALL TO authenticated
  USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.crm_my_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  full_name text NOT NULL CHECK (length(btrim(full_name)) BETWEEN 1 AND 120),
  phone text NOT NULL DEFAULT '' CHECK (length(phone) <= 20),
  email text NOT NULL DEFAULT '' CHECK (length(email) <= 254),
  company text NOT NULL DEFAULT '' CHECK (length(company) <= 150),
  city text NOT NULL DEFAULT '' CHECK (length(city) <= 80),
  notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 1000),
  category_id uuid REFERENCES public.crm_contact_categories(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_my_contacts_owner ON public.crm_my_contacts(owner_id, full_name);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_my_contacts TO authenticated;
GRANT ALL ON public.crm_my_contacts TO service_role;
ALTER TABLE public.crm_my_contacts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own contacts" ON public.crm_my_contacts;
CREATE POLICY "Own contacts" ON public.crm_my_contacts FOR ALL TO authenticated
  USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());

-- Category the person gave to a contact that came from a lead (the lead's customer record itself is not changed).
CREATE TABLE IF NOT EXISTS public.crm_lead_contact_tags (
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  customer_id uuid NOT NULL REFERENCES public.crm_customers(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.crm_contact_categories(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, customer_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_lead_contact_tags TO authenticated;
GRANT ALL ON public.crm_lead_contact_tags TO service_role;
ALTER TABLE public.crm_lead_contact_tags ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own lead contact tags" ON public.crm_lead_contact_tags;
-- Only for customers the person can already see under the CRM's own rules.
CREATE POLICY "Own lead contact tags" ON public.crm_lead_contact_tags FOR ALL TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid() AND EXISTS (SELECT 1 FROM public.crm_customers c WHERE c.id = customer_id));

-- A category from someone else can never be attached to my contact (and vice versa).
CREATE OR REPLACE FUNCTION public.crm_contact_category_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF NEW.category_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.crm_contact_categories k WHERE k.id = NEW.category_id AND k.owner_id = NEW.owner_id) THEN
    RAISE EXCEPTION 'Choose one of your own categories' USING ERRCODE = '42501';
  END IF;
  IF TG_TABLE_NAME = 'crm_my_contacts' THEN NEW.updated_at := now(); END IF;
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS crm_my_contacts_category_guard ON public.crm_my_contacts;
CREATE TRIGGER crm_my_contacts_category_guard BEFORE INSERT OR UPDATE ON public.crm_my_contacts FOR EACH ROW EXECUTE FUNCTION public.crm_contact_category_guard();
DROP TRIGGER IF EXISTS crm_lead_contact_tags_category_guard ON public.crm_lead_contact_tags;
CREATE TRIGGER crm_lead_contact_tags_category_guard BEFORE INSERT OR UPDATE ON public.crm_lead_contact_tags FOR EACH ROW EXECUTE FUNCTION public.crm_contact_category_guard();

COMMIT;
