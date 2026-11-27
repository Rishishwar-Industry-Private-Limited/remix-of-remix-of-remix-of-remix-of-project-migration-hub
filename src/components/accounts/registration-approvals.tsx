import { useCallback, useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Check, Copy, KeyRound, RefreshCw, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { generateRegistrationCredentials } from '@/lib/accounts/registration-credentials.functions';
import { canGenerateCredentials, readSignupType, signupTypeInfo, type RegistrationApprovalType } from '@/lib/auth/signup-types';
import { formatInvestmentAmount } from '@/lib/auth/investment-amount';

type Row = {
  id: string; user_id: string | null; email: string | null; user_type: string; full_name: string;
  phone: string | null; referral_code: string | null; investment_amount: number | null;
  mapped_staff_id: string | null; staff_status: string; admin_status: string;
  application_code: string | null; credentials_generated_at: string | null; created_at: string;
};

export type GeneratedCreds = { requestId: string; fullName: string; userId: string; password: string; portalPath: string; userType: string };

export function GeneratedCredentialsBox({ creds, onClose }: { creds: GeneratedCreds; onClose?: () => void }) {
  const copy = (text: string, label: string) => void navigator.clipboard.writeText(text).then(() => toast.success(`${label} copied`));
  const fullText = `RILOYD Login Credentials (${creds.fullName})\nLogin URL: ${typeof window !== 'undefined' ? window.location.origin : ''}${creds.portalPath}\nUser ID: ${creds.userId}\nPassword: ${creds.password}\n(Please set your own password at first sign-in.)`;
  return <div role="status" className="grid gap-3 rounded-xl border border-primary/50 bg-accent/40 p-4 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="flex items-center gap-2 font-bold text-foreground"><KeyRound className="size-4 text-primary" />User ID &amp; Password generated for {creds.fullName}</p>
      {onClose && <Button size="sm" variant="ghost" onClick={onClose}>Hide</Button>}
    </div>
    <div className="grid gap-2 sm:grid-cols-2">
      <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2">
        <div className="min-w-0"><span className="block text-[11px] text-muted-foreground">User ID (Email)</span><strong className="break-all font-mono text-xs">{creds.userId}</strong></div>
        <Button size="icon" variant="outline" aria-label="Copy User ID" onClick={() => copy(creds.userId, 'User ID')}><Copy className="size-3.5" /></Button>
      </div>
      <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2">
        <div className="min-w-0"><span className="block text-[11px] text-muted-foreground">Temporary Password</span><strong className="break-all font-mono text-xs">{creds.password}</strong></div>
        <Button size="icon" variant="outline" aria-label="Copy Password" onClick={() => copy(creds.password, 'Password')}><Copy className="size-3.5" /></Button>
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs text-muted-foreground">Share privately with the applicant. They sign in at <strong>{creds.portalPath}</strong> and set their own password on first sign-in.</p>
      <Button size="sm" onClick={() => copy(fullText, 'Login details')}><Copy className="size-3.5" />Copy ID &amp; Password</Button>
    </div>
  </div>;
}

export function RegistrationApprovals({ types, heading = 'Registration approvals', intro }: { types?: readonly RegistrationApprovalType[]; heading?: string; intro?: string }) {
  const generate = useServerFn(generateRegistrationCredentials);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'generated' | 'rejected'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [generated, setGenerated] = useState<Record<string, GeneratedCreds>>({});

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('account_signup_requests').select('*').order('created_at', { ascending: false }).limit(300);
    if (types?.length) q = q.in('user_type', [...types]);
    const { data, error } = await q;
    if (error) toast.error(error.message);
    else setRows((data ?? []) as Row[]);
    setLoading(false);
  }, [types]);

  useEffect(() => { void load(); }, [load]);

  async function decide(id: string, approve: boolean) {
    setBusyId(id);
    const { error } = await supabase.rpc('registration_request_decide', { _id: id, _approve: approve });
    setBusyId(null);
    if (error) { toast.error(error.message); return; }
    toast.success(approve ? 'Approved — click "Generate Now" to create User ID & Password.' : 'Registration rejected.');
    void load();
  }

  async function generateNow(row: Row) {
    setBusyId(row.id);
    try {
      const res = await generate({ data: { requestId: row.id } });
      setGenerated(prev => ({ ...prev, [row.id]: { requestId: row.id, fullName: res.fullName, userId: res.userId, password: res.password, portalPath: res.portalPath, userType: res.userType } }));
      toast.success('User ID & Password generated.');
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not generate credentials.');
    } finally {
      setBusyId(null);
    }
  }

  const visible = rows.filter(r => {
    if (typeFilter !== 'all' && r.user_type !== typeFilter) return false;
    if (filter === 'pending') return r.admin_status === 'pending';
    if (filter === 'approved') return canGenerateCredentials(r);
    if (filter === 'generated') return Boolean(r.credentials_generated_at || r.user_id);
    if (filter === 'rejected') return r.admin_status === 'rejected';
    return true;
  });

  const statusTone = (r: Row) =>
    r.credentials_generated_at || r.user_id ? 'border-primary/50 bg-primary/15 text-foreground'
      : r.admin_status === 'approved' ? 'border-primary bg-primary/15 text-primary'
      : r.admin_status === 'rejected' ? 'border-destructive/50 bg-destructive/15 text-destructive'
      : 'border-border bg-secondary text-secondary-foreground';

  const statusLabel = (r: Row) =>
    r.credentials_generated_at || r.user_id ? 'ID & Password generated'
      : r.admin_status === 'approved' ? 'Approved — ready to generate'
      : r.admin_status === 'rejected' ? 'Rejected'
      : 'Pending approval';

  return <section className="grid gap-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-xl font-extrabold">{heading}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{intro ?? 'Registrations from Volunteer, Mentor, Investor, Startup and Business forms. Approve a registration, then click Generate Now to create their User ID & Password.'}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Filter by status" value={filter} onChange={e => setFilter(e.target.value as typeof filter)} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
          <option value="all">All statuses ({rows.length})</option>
          <option value="pending">Pending approval</option>
          <option value="approved">Approved — ready to generate</option>
          <option value="generated">ID &amp; Password generated</option>
          <option value="rejected">Rejected</option>
        </select>
        {!types && <select aria-label="Filter by category" value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
          <option value="all">All categories</option>
          <option value="volunteer">Volunteer</option>
          <option value="mentor">Mentor</option>
          <option value="investor">Investor</option>
          <option value="startup">Startup</option>
          <option value="business">Business</option>
        </select>}
        <Button variant="outline" size="icon" aria-label="Refresh registrations" disabled={loading} onClick={() => void load()}><RefreshCw className="size-4" /></Button>
      </div>
    </div>

    {loading ? <p className="text-sm text-muted-foreground">Loading registrations…</p>
      : visible.length === 0 ? <p className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">No registration requests match this filter.</p>
      : <div className="grid gap-3">{visible.map(r => {
        const t = readSignupType(r.user_type);
        const readyToGenerate = canGenerateCredentials(r);
        const creds = generated[r.id];
        const busy = busyId === r.id;
        return <div key={r.id} className="grid gap-3 rounded-xl border border-border bg-card p-4 text-card-foreground">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold">{r.full_name || r.email}</p>
                <span className="rounded-full border border-border bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground">{t ? signupTypeInfo[t].label : r.user_type}</span>
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusTone(r)}`}>{statusLabel(r)}</span>
              </div>
              <p className="mt-1 break-all text-xs text-muted-foreground">{r.email}{r.phone ? ` · ${r.phone}` : ''}{r.application_code ? ` · Ref ${r.application_code}` : ''}{r.referral_code ? ` · Code ${r.referral_code}` : ''} · {new Date(r.created_at).toLocaleDateString('en-IN')}</p>
              {r.user_type === 'investor' && r.investment_amount != null && <p className="mt-1 text-xs">Planned investment: <strong>{formatInvestmentAmount(r.investment_amount)}</strong></p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {r.admin_status === 'pending' && <>
                <Button size="sm" disabled={busy} onClick={() => void decide(r.id, true)}><Check className="size-4" />{busy ? 'Saving…' : 'Approve'}</Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void decide(r.id, false)}><X className="size-4" />Reject</Button>
              </>}
              {readyToGenerate && <Button size="sm" disabled={busy} onClick={() => void generateNow(r)}><KeyRound className="size-4" />{busy ? 'Generating…' : 'Generate Now'}</Button>}
              {r.credentials_generated_at && !creds && <span className="text-xs text-muted-foreground">Generated {new Date(r.credentials_generated_at).toLocaleDateString('en-IN')}</span>}
            </div>
          </div>
          {creds && <GeneratedCredentialsBox creds={creds} onClose={() => setGenerated(prev => { const next = { ...prev }; delete next[r.id]; return next; })} />}
        </div>;
      })}</div>}
  </section>;
}