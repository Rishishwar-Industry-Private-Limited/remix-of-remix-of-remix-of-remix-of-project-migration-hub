import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { matchInvestorsForStartup, type InvestorMatchResult } from '@/lib/investment/investor-match.functions';
import { startupInputSchema } from '@/lib/investment/investor-match';

const inr = (n: number) => n > 0 ? `₹${Math.round(n).toLocaleString('en-IN')}` : 'No limit';
const empty = { name: '', sector: '', stage: '', city: '', amount: '', instrument: '', revenue: '', pitch: '', useOfFunds: '' };

export function InvestorMatchDesk() {
  const run = useServerFn(matchInvestorsForStartup);
  const [f, setF] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [res, setRes] = useState<InvestorMatchResult | null>(null);
  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const submit = async () => {
    setErr('');
    const parsed = startupInputSchema.safeParse({ ...f, amount: Number(f.amount) });
    if (!parsed.success) { setErr('Please fill the name, sector, stage, funding amount and a pitch of at least 20 characters.'); return; }
    setBusy(true);
    try { const r = await run({ data: parsed.data }); if ('error' in r) setErr(r.error); else setRes(r); }
    catch { setErr('The investor match could not run. Please try again.'); }
    finally { setBusy(false); }
  };
  const field = (k: keyof typeof empty, label: string, ph: string, type = 'text') => <label className="grid gap-1 text-sm"><span className="font-medium">{label}</span><Input type={type} value={f[k]} onChange={set(k)} placeholder={ph} /></label>;
  return <div className="space-y-5">
    <p className="text-sm text-muted-foreground">Enter the startup's profile and funding need. AI checks the verified investors and explains who fits and why. Investor names and contact details are never sent to the AI.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      {field('name', 'Startup name *', 'e.g. AgroNext')}{field('sector', 'Sector *', 'e.g. AgriTech')}
      {field('stage', 'Stage *', 'e.g. Seed, Pre-Series A')}{field('city', 'City / state', 'e.g. Jaipur, Rajasthan')}
      {field('amount', 'Funding needed (₹) *', 'e.g. 5000000', 'number')}{field('instrument', 'Type of funding', 'Equity, debt, convertible…')}
      {field('revenue', 'Revenue / traction', 'e.g. ₹4 lakh monthly, 2,000 users')}
    </div>
    <label className="grid gap-1 text-sm"><span className="font-medium">Pitch / what the startup does *</span><Textarea rows={4} value={f.pitch} onChange={set('pitch')} /></label>
    <label className="grid gap-1 text-sm"><span className="font-medium">Use of funds</span><Textarea rows={2} value={f.useOfFunds} onChange={set('useOfFunds')} /></label>
    <div className="flex gap-2"><Button onClick={() => void submit()} disabled={busy}><Sparkles className="size-4" />{busy ? 'Matching investors…' : 'Find matching investors'}</Button>{res ? <Button variant="outline" onClick={() => { setRes(null); setF(empty); }}>Start again</Button> : null}</div>
    {err ? <p role="alert" className="text-sm text-destructive">{err}</p> : null}
    {res ? <div className="space-y-3">
      <div className="dash-card p-4"><p className="text-sm">{res.summary}</p><p className="mt-1 text-xs text-muted-foreground">{res.considered} verified investors checked</p></div>
      {res.picks.length === 0 ? <p className="text-sm text-muted-foreground">No investor fits this startup right now.</p> : res.picks.map(p => <div key={p.investor.user_id} className="dash-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold">{p.investor.full_name} <span className="text-xs font-normal text-muted-foreground">{p.investor.investor_code}</span></p><p className="text-xs text-muted-foreground">{[p.investor.investor_type, p.investor.organization, p.investor.geography].filter(Boolean).join(' · ')}</p></div>
          <span className={`rounded-full px-3 py-1 text-sm font-bold ${p.score >= 70 ? 'bg-primary/15 text-primary' : p.score >= 40 ? 'bg-muted' : 'bg-destructive/10 text-destructive'}`}>{p.score}/100</span></div>
        <p className="mt-2 text-xs">Ticket size: {inr(p.investor.min_ticket)} – {inr(p.investor.max_ticket)} {p.ticketFits ? <span className="text-primary">· amount fits</span> : <span className="text-destructive">· amount outside range</span>}</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{p.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
        {p.concerns && p.concerns !== 'None' ? <p className="mt-2 text-xs text-muted-foreground">Concern: {p.concerns}</p> : null}
      </div>)}
    </div> : null}
  </div>;
}
