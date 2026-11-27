import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { CheckCircle2, Handshake, ShieldCheck, Sparkles } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { areaCls, ErrorNote, Field, inputCls, Panel, Pill } from '@/components/work/common';
import { matchInvestorsForFounder, type FounderInvestorMatchResult } from '@/lib/investment/investor-match.functions';
import { startupInputSchema } from '@/lib/investment/investor-match';
import { categoryLabels, type Category } from '@/lib/ventures/rules';

const inr = (n: number) => (n > 0 ? `₹${Math.round(n).toLocaleString('en-IN')}` : 'No limit');
const empty = { name: '', sector: '', stage: '', city: '', amount: '', instrument: 'CCPS / Equity', revenue: '', pitch: '', useOfFunds: '' };

export function FounderInvestorMatch({ uid }: { uid: string }) {
  const runMatch = useServerFn(matchInvestorsForFounder);
  const [f, setF] = useState(empty);
  const [prefilled, setPrefilled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [res, setRes] = useState<FounderInvestorMatchResult | null>(null);
  const [requestedCodes, setRequestedCodes] = useState<Record<string, boolean>>({});

  const profile = useQuery({
    queryKey: ['founder-match-prefill', uid],
    queryFn: async () => {
      const [{ data: client }, { data: funding }] = await Promise.all([
        supabase.from('venture_clients').select('id, name, kind, category, sector, city, pitch').eq('owner_user_id', uid).maybeSingle(),
        supabase.from('inv_funding').select('startup_name, industry, stage, location, funding_required, investment_type, overview').eq('owner_user_id', uid).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      ]);
      return { client, funding };
    },
  });

  useEffect(() => {
    if (prefilled || !profile.data) return;
    const { client, funding } = profile.data;
    if (!client && !funding) return;
    const catLabel = client?.category ? (categoryLabels[client.category as Category] ?? client.category) : '';
    setF(prev => ({
      ...prev,
      name: funding?.startup_name || client?.name || prev.name,
      sector: funding?.industry || client?.sector || prev.sector,
      stage: funding?.stage || catLabel || prev.stage,
      city: funding?.location || client?.city || prev.city,
      amount: funding?.funding_required ? String(funding.funding_required) : prev.amount,
      instrument: funding?.investment_type || prev.instrument,
      pitch: funding?.overview || client?.pitch || prev.pitch,
    }));
    setPrefilled(true);
  }, [profile.data, prefilled]);

  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setF(p => ({ ...p, [k]: e.target.value }));

  const submit = async () => {
    setErr('');
    const parsed = startupInputSchema.safeParse({ ...f, amount: Number(f.amount) });
    if (!parsed.success) {
      setErr('Enter your startup name, sector, stage, a positive funding amount (₹), and a pitch of at least 20 characters.');
      return;
    }
    setBusy(true);
    try {
      const r = await runMatch({ data: parsed.data });
      if ('error' in r) setErr(r.error);
      else setRes(r);
    } catch {
      setErr('Investor matchmaking could not run right now. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const requestIntro = async (investorCode: string, score: number) => {
    const clientId = profile.data?.client?.id;
    if (!clientId) {
      toast.error('Complete your Company Profile first to request an RM introduction.');
      return;
    }
    const { error } = await supabase.from('venture_tickets').insert({
      client_id: clientId,
      topic: 'funding',
      subject: `Investor Match Intro Request · ${investorCode}`,
      body: `AI Investor Match (${score}/100) for ${f.name} (${f.sector}, ask ${inr(Number(f.amount))}). Please evaluate and coordinate an RM-mediated introduction with ${investorCode}.`,
    });
    if (error) toast.error(error.message);
    else {
      setRequestedCodes(prev => ({ ...prev, [investorCode]: true }));
      toast.success(`Introduction request for ${investorCode} sent to your RILOYD RM.`);
    }
  };

  return (
    <div className="grid gap-5">
      <Panel title="AI Investor Matchmaking" actions={<Pill tone="info"><ShieldCheck className="mr-1 inline size-3" />Blind-investor privacy</Pill>}>
        <p className="mb-4 text-sm text-muted-foreground">
          Match your startup&apos;s sector, stage and funding ask against RILOYD&apos;s verified investor pool. Investor identities stay private until RM verification and authorized deal closure.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Startup / business name *"><input className={inputCls} value={f.name} onChange={set('name')} placeholder="e.g. AgroNext" /></Field>
          <Field label="Sector / industry *"><input className={inputCls} value={f.sector} onChange={set('sector')} placeholder="e.g. AgriTech, FinTech, SaaS" /></Field>
          <Field label="Stage / category *"><input className={inputCls} value={f.stage} onChange={set('stage')} placeholder="e.g. MVP, Early traction, Seed" /></Field>
          <Field label="City / state"><input className={inputCls} value={f.city} onChange={set('city')} placeholder="e.g. Bengaluru, Jaipur" /></Field>
          <Field label="Funding needed (₹) *"><input className={inputCls} type="number" min={1} value={f.amount} onChange={set('amount')} placeholder="e.g. 5000000" /></Field>
          <Field label="Instrument"><input className={inputCls} value={f.instrument} onChange={set('instrument')} placeholder="CCPS, Equity, Debt, Convertible" /></Field>
          <Field label="Current revenue / traction"><input className={inputCls} value={f.revenue} onChange={set('revenue')} placeholder="e.g. ₹3L MRR, 1,500 users" /></Field>
          <Field label="Use of funds"><input className={inputCls} value={f.useOfFunds} onChange={set('useOfFunds')} placeholder="Product, hiring, GTM" /></Field>
        </div>
        <div className="mt-3">
          <Field label="Pitch / what your startup builds *">
            <textarea rows={3} className={areaCls} value={f.pitch} onChange={set('pitch')} placeholder="Explain the problem, solution, customer segment and traction in 2–4 sentences…" />
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => void submit()}>
            <Sparkles className="size-4" />{busy ? 'Matching verified investors…' : 'Find matching investors'}
          </Button>
          {res && <Button variant="outline" onClick={() => setRes(null)}>Clear results</Button>}
        </div>
        <ErrorNote error={err ? new Error(err) : null} />
      </Panel>

      {res && (
        <Panel title={`Match results (${res.picks.length} best fit${res.picks.length === 1 ? '' : 's'})`} actions={<Pill tone="muted">{res.considered} verified investors scanned</Pill>}>
          <p className="mb-4 rounded-lg border border-border bg-muted/40 p-3 text-sm">{res.summary}</p>
          {res.picks.length === 0 ? (
            <p className="text-sm text-muted-foreground">No strong investor matches yet for these parameters. Try publishing your Funding Profile so your RM can match incoming investors automatically.</p>
          ) : (
            <div className="grid gap-4">
              {res.picks.map(p => (
                <article key={p.investor.investor_code} className="rounded-lg border border-border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold">{p.investor.investor_code}</h3>
                        <Pill tone="info">{p.investor.investor_type}</Pill>
                        {p.investor.geography && <span className="text-xs text-muted-foreground">{p.investor.geography}</span>}
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Ticket range: {inr(p.investor.min_ticket)} – {inr(p.investor.max_ticket)}{' '}
                        <span className={p.ticketFits ? 'font-semibold text-primary' : 'font-semibold text-destructive'}>
                          · {p.ticketFits ? 'Ask fits ticket size' : 'Outside usual ticket range'}
                        </span>
                      </p>
                    </div>
                    <div className="text-right">
                      <Pill tone={p.score >= 70 ? 'success' : p.score >= 45 ? 'warning' : 'danger'}>{p.score}/100 Match</Pill>
                    </div>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${p.score}%` }} />
                  </div>
                  {(p.investor.industries.length > 0 || p.investor.preferred_stages.length > 0) && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {p.investor.industries.slice(0, 5).map(ind => <Pill key={ind} tone="muted">{ind}</Pill>)}
                      {p.investor.preferred_stages.slice(0, 3).map(st => <Pill key={st} tone="muted">{st}</Pill>)}
                    </div>
                  )}
                  <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
                    {p.reasons.map((r, i) => <li key={i}>{r}</li>)}
                  </ul>
                  {p.concerns && p.concerns !== 'None' && (
                    <p className="mt-2 text-xs text-muted-foreground"><strong>Point to prepare:</strong> {p.concerns}</p>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant={requestedCodes[p.investor.investor_code] ? 'outline' : 'default'}
                      disabled={requestedCodes[p.investor.investor_code]}
                      onClick={() => void requestIntro(p.investor.investor_code, p.score)}
                    >
                      {requestedCodes[p.investor.investor_code] ? <><CheckCircle2 className="size-3.5" />RM Intro Requested</> : <><Handshake className="size-3.5" />Request RM Introduction</>}
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}