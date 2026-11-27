ALTER TABLE public.account_signup_requests ADD COLUMN IF NOT EXISTS investment_amount numeric;
ALTER TABLE public.account_signup_requests ADD CONSTRAINT signup_investment_amount_positive CHECK (investment_amount IS NULL OR (user_type = 'investor' AND investment_amount > 0 AND investment_amount < 'Infinity'::numeric));
CREATE OR REPLACE FUNCTION public.signup_capture_investment_amount() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE amount_text text;
BEGIN
  IF NEW.user_type = 'investor' AND NEW.investment_amount IS NULL THEN
    SELECT raw_user_meta_data->>'investment_amount' INTO amount_text FROM auth.users WHERE id = NEW.user_id;
    IF amount_text IS NOT NULL AND amount_text <> '' THEN
      IF amount_text !~ '^[0-9]+(\.[0-9]{1,2})?$' THEN RAISE EXCEPTION 'Enter a valid investment amount in INR'; END IF;
      NEW.investment_amount := amount_text::numeric;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.signup_capture_investment_amount() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER signup_capture_investment_amount BEFORE INSERT ON public.account_signup_requests FOR EACH ROW EXECUTE FUNCTION public.signup_capture_investment_amount();