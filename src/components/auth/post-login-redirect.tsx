import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { takeReturnPath } from "@/lib/auth/social-return";

/** After a Google / Microsoft / Apple sign-in lands on the home page, open the dashboard the person started from. */
export function PostLoginRedirect() {
  const navigate = useNavigate();
  useEffect(() => {
    const go = () => { const path = takeReturnPath(); if (path && path !== window.location.pathname) void navigate({ href: path }); };
    void supabase.auth.getSession().then(({ data }) => { if (data.session) go(); });
    const { data } = supabase.auth.onAuthStateChange((event, session) => { if (event === "SIGNED_IN" && session) go(); });
    return () => data.subscription.unsubscribe();
  }, [navigate]);
  return null;
}
