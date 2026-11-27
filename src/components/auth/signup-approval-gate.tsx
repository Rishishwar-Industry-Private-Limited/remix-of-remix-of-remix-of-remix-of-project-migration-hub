import { useEffect, useState } from 'react';
import { useRouterState } from '@tanstack/react-router';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { signupAccess, signupTypes, signupTypeInfo, type SignupRequestState } from '@/lib/auth/signup-types';

const portals = signupTypes.map(t => signupTypeInfo[t].portal);

/** Covers self-sign-up portals with a "waiting for approval" screen until Admin approves the person's sign-up request. */
export function SignupApprovalGate() {
  const path = useRouterState({ select: s => s.location.pathname.replace(/\/$/, '') });
  const [req, setReq] = useState<SignupRequestState | null | undefined>(undefined);
  useEffect(() => {
    if (!portals.includes(path)) return;
    let live = true;
    const load = async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) { if (live) setReq(null); return; }
      const { data } = await supabase.from('account_signup_requests').select('staff_status, admin_status, mapped_staff_id').eq('user_id', u.user.id).maybeSingle();
      if (live) setReq(data ?? null);
    };
    void load();
    const { data: sub } = supabase.auth.onAuthStateChange(e => { if (e === 'SIGNED_IN' || e === 'SIGNED_OUT') void load(); });
    return () => { live = false; sub.subscription.unsubscribe(); };
  }, [path]);
  if (!portals.includes(path) || !req) return null;
  const state = signupAccess(req);
  if (state === 'open') return null;
  const text = state === 'waiting_staff' ? 'The employee whose code you entered is setting up your account. After that, Admin approves your portal access.'
    : state === 'waiting_admin' ? 'Your account is waiting for Admin approval. You can use the portal once Admin approves it.'
    : 'Your sign-up request was not approved. Please contact RILOYD support.';
  return <div className="fixed inset-0 z-50 grid place-items-center bg-background p-4">
    <div className="grid max-w-md gap-3 rounded-2xl border border-border bg-card p-6 text-card-foreground">
      <h1 className="text-xl font-extrabold">{state === 'rejected' ? 'Request not approved' : 'Waiting for approval'}</h1>
      <p className="text-sm text-muted-foreground">{text}</p>
      <Button variant="outline" onClick={() => void supabase.auth.signOut()}>Sign out</Button>
    </div>
  </div>;
}
