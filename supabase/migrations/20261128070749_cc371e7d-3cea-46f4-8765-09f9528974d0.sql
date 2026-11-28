CREATE OR REPLACE FUNCTION public._lovable_apply_sql(_sql text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN EXECUTE _sql; END $$;
REVOKE ALL ON FUNCTION public._lovable_apply_sql(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._lovable_apply_sql(text) TO service_role;