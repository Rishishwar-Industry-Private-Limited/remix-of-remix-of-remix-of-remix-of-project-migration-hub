import { useCallback, useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { createClientAccount } from '@/lib/accounts/client-accounts.functions';
import { readSignupType, signupTypeInfo, signupTypes, type SignupType } from '@/lib/auth/signup-types';
import { parseInvestmentAmount, formatInvestmentAmount } from '@/lib/auth/investment-amount';

type Row = { id: string; full_name: string; email: string | null; user_type: string; investment_amount: number | null; admin_status: string; created_at: string };

/** CRM: Sales team creates startup/investor/mentor/... accounts. Portal access opens only after Administrator approval. */
export function ClientAccounts({ userId }: { userId: string }) {
  const create = useServerFn(createClientAccount);
  const [type, setType] = useState<SignupType>('startup');
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<{ email: string; password: string } | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const load = useCallback(async () => {
    const { data } = await supabase.from('account_signup_requests').select('id, full_name, email, user_type, investment_amount, admin_status, created_at').eq('mapped_staff_id', userId).order('created_at', { ascending: false }).limit(200);
    setRows((data ?? []) as Row[]);
  }, [userId]);
  useEffect(() => { void load(); }, [load]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; const f = new FormData(form);
    setBusy(true);
    try {
      const investmentAmount = parseInvestmentAmount(type, f.get('investmentAmount'));
      const r = await create({ data: { type, fullName: String(f.get('name') ?? ''), email: String(f.get('email') ?? ''), phone: String(f.get('phone') ?? ''), ...(investmentAmount !== null ? { investmentAmount } : {}) } });
      setMade(r); form.reset(); toast.success('Account created — waiting for Administrator approval'); void load();
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Could not create the account'); }
    setBusy(false);
  }

  return <div className="grid gap-4">
    <form onSubmit={submit} className="dash-card grid gap-3 p-4 sm:grid-cols-2">
      <div className="sm:col-span-2"><h2 className="text-lg font-bold">Create client account</h2><p className="text-xs text-muted-foreground">For startups, investors, mentors, volunteers, job seekers and institutes. The Administrator must approve before they can use their portal.</p></div>
      <div className="grid gap-1.5"><Label htmlFor="ca-type">Account for</Label>
        <select id="ca-type" value={type} onChange={e => setType(e.target.value as SignupType)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
          {signupTypes.map(t => <option key={t} value={t}>{signupTypeInfo[t].label}</option>)}</select></div>
      {type === 'investor' && <div className="grid gap-1.5"><Label htmlFor="ca-investment">How much do they want to invest? (INR)</Label><Input id="ca-investment" name="investmentAmount" type="number" inputMode="decimal" min="0.01" step="0.01" required placeholder="e.g. 2500000" /></div>}
      <div className="grid gap-1.5"><Label htmlFor="ca-name">Full name</Label><Input id="ca-name" name="name" required minLength={2} /></div>
      <div className="grid gap-1.5"><Label htmlFor="ca-email">Email</Label><Input id="ca-email" name="email" type="email" required /></div>
      <div className="grid gap-1.5"><Label htmlFor="ca-phone">Mobile (optional)</Label><Input id="ca-phone" name="phone" type="tel" /></div>
      <div className="sm:col-span-2"><Button type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</Button></div>
      {made && <p role="status" className="rounded-md border border-border bg-muted/40 p-3 text-sm sm:col-span-2">Share with the person: email <strong>{made.email}</strong>, temporary password <strong className="font-mono">{made.password}</strong>. They must change it at first sign-in, and can use the portal after Administrator approval.</p>}
    </form>
    <div className="dash-card p-4"><h3 className="font-semibold">Accounts I created</h3>
      {rows.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">None yet.</p> :
      <ul className="mt-2 divide-y divide-border text-sm">{rows.map(r => { const t = readSignupType(r.user_type); return <li key={r.id} className="flex flex-wrap justify-between gap-2 py-2"><span>{r.full_name} <span className="text-muted-foreground">· {t ? signupTypeInfo[t].label : r.user_type} · {r.email}{r.investment_amount != null ? ` · Planned investment: ${formatInvestmentAmount(r.investment_amount)}` : ''}</span></span><span className="text-xs">Administrator approval: <strong>{r.admin_status}</strong></span></li>; })}</ul>}
    </div>
  </div>;
}
