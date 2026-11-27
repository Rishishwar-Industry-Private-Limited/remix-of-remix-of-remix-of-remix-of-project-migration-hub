import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Calculator, CheckCircle2, Download, FileSpreadsheet, Send, ShieldCheck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Empty, Field, inputCls, Loading, Panel, Pill } from '@/components/work/common';
import { computeValuation, type ValuationInput, type ValuationSummary, type VerifierSignature } from '@/lib/investment/valuation-engine';
import { evaluateFundingReadiness, type ComplianceActionTarget } from '@/lib/investment/compliance-pipeline';
import { downloadBalanceSheetPdf, downloadValuationSheetPdf } from '@/lib/investment/valuation-pdf';
import { categoriesForKind, categoryLabels, defaultCategoryForKind } from '@/lib/ventures/rules';

export type ValuationReport = {
  id: string; report_code: string; owner_user_id: string; client_id: string | null; funding_id: string | null; company_name: string;
  entity_kind: 'startup' | 'business'; category: string; sector: string; inputs: Partial<ValuationInput>; valuation_result: Partial<ValuationSummary>;
  calculated_valuation: number; recommended_min: number; recommended_max: number; status: string; submitted_at: string | null;
  verified_valuation: number | null; verifier_notes: string; signatures: VerifierSignature[]; verified_at: string | null; created_at: string; updated_at: string;
};

const db = supabase as unknown as { from: (t: string) => any; rpc: (f: string, a?: object) => any };
export const rupee = (n: number) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
export const statusTone = (s: string) => (s === 'verified' ? 'success' : s === 'rejected' ? 'danger' : s === 'revision_requested' ? 'warning' : s === 'draft' ? 'muted' : 'info') as 'success' | 'danger' | 'warning' | 'muted' | 'info';

const blank = (): ValuationInput => ({
  companyName: '', entityKind: 'startup', category: 'idea', sector: '', fundingAsk: 0, asOfDate: new Date().toISOString().slice(0, 10),
  cashAndBank: 0, accountsReceivable: 0, inventoryAndPrepaid: 0, fixedAssetsNet: 0, intangibleAndIpAssets: 0, accountsPayableAndDues: 0,
  shortTermDebt: 0, longTermDebt: 0, paidUpCapital: 100000, annualRevenue: 0, annualCogs: 0, annualOpex: 0, monthlyBurn: 0, yoyGrowthPct: 0,
  ideaQuality: 3, prototypeReadiness: 3, teamStrength: 3, marketSizeScore: 3, tractionAndIp: 3, hasCinOrReg: false, hasGst: false, hasDpiit: false, hasUdyam: false,
});

/** Guided questions: every financial number is asked in plain words. */
const moneyQuestions: [keyof ValuationInput, string, string][] = [
  ['cashAndBank', 'How much money is in your bank accounts and cash today? (₹)', 'Assets'],
  ['accountsReceivable', 'How much do customers still owe you? (₹)', 'Assets'],
  ['inventoryAndPrepaid', 'Value of stock / inventory and advance payments made (₹)', 'Assets'],
  ['fixedAssetsNet', 'Value of machines, computers, furniture, vehicles, property (after wear) (₹)', 'Assets'],
  ['intangibleAndIpAssets', 'Value of software, patents, trademarks, IP (₹)', 'Assets'],
  ['accountsPayableAndDues', 'Bills, salaries, GST/TDS still to be paid (₹)', 'Liabilities'],
  ['shortTermDebt', 'Loans / overdraft to be repaid within 12 months (₹)', 'Liabilities'],
  ['longTermDebt', 'Long-term loans, debentures or convertible notes (₹)', 'Liabilities'],
  ['paidUpCapital', 'Total money invested by founders/shareholders as share capital (₹)', 'Equity'],
  ['annualRevenue', 'Total sales / revenue in the last 12 months (₹)', 'Profit & Loss'],
  ['annualCogs', 'Direct cost of goods / services sold in last 12 months (₹)', 'Profit & Loss'],
  ['annualOpex', 'Other yearly expenses: salaries, rent, marketing, tech (₹)', 'Profit & Loss'],
  ['monthlyBurn', 'Average money spent per month (₹)', 'Profit & Loss'],
  ['yoyGrowthPct', 'Expected revenue growth next year (%)', 'Profit & Loss'],
  ['fundingAsk', 'How much funding are you raising? (₹)', 'Funding'],
];
const ratingQuestions: [keyof ValuationInput, string][] = [
  ['ideaQuality', 'How strong and unique is your idea / product?'],
  ['prototypeReadiness', 'How ready is your product (1 = idea, 5 = selling)?'],
  ['teamStrength', 'How experienced is your founding team?'],
  ['marketSizeScore', 'How big is your target market?'],
  ['tractionAndIp', 'Customers, pilots, partnerships or patents so far?'],
];

type ClientRow = { id: string; name: string | null; kind: string | null; category: string | null; sector: string | null; city: string | null; founder_name: string | null; cin: string | null; gst: string | null; pitch: string | null };
type FundingRow = { id: string; startup_name: string | null; industry: string | null; funding_required: number | null; investment_type: string | null };

function goTo(target: ComplianceActionTarget) { window.location.hash = target; window.dispatchEvent(new HashChangeEvent('hashchange')); }

function useMyData(uid: string) {
  return useQuery({
    queryKey: ['valuation-calc', uid],
    queryFn: async () => {
      const [client, funding, reports] = await Promise.all([
        db.from('venture_clients').select('*').eq('owner_user_id', uid).maybeSingle(),
        db.from('inv_funding').select('id,startup_name,industry,stage,funding_required,proposed_valuation,investment_type').eq('owner_user_id', uid).order('created_at', { ascending: false }).limit(1).maybeSingle(),
        db.from('startup_valuation_reports').select('*').eq('owner_user_id', uid).order('created_at', { ascending: false }),
      ]);
      if (reports.error) throw reports.error;
      const c = client.data as ClientRow | null; const f = funding.data as FundingRow | null;
      const [docs, cap, invDocs] = await Promise.all([
        c ? db.from('venture_documents').select('id,doc_type,status,file_path,file_name,review_note').eq('client_id', c.id) : Promise.resolve({ data: [] }),
        f ? db.from('inv_cap_table_entries').select('id').eq('funding_id', f.id) : Promise.resolve({ data: [] }),
        f ? db.from('inv_documents').select('id').eq('funding_id', f.id) : Promise.resolve({ data: [] }),
      ]);
      return { client: c, funding: f, reports: (reports.data ?? []) as ValuationReport[], docs: (docs.data ?? []) as any[], capCount: (cap.data ?? []).length, invDocCount: (invDocs.data ?? []).length };
    },
  });
}

export function FundingReadinessPipeline({ uid }: { uid: string }) {
  const q = useMyData(uid);
  if (q.isPending) return <Loading />;
  const d = q.data; if (!d) return <Empty>Could not load your readiness data.</Empty>;
  const latest = d.reports[0];
  const res = evaluateFundingReadiness({
    client: d.client, fundingType: d.funding?.investment_type ?? 'equity', ventureDocs: d.docs, investmentDocsCount: d.invDocCount, capTableCount: d.capCount,
    latestValuation: latest ? { status: latest.status, calculated_valuation: Number(latest.calculated_valuation), hasBalanceSheet: Boolean(latest.inputs && Number(latest.inputs.paidUpCapital ?? 0) >= 0 && latest.calculated_valuation > 0), signaturesCount: (latest.signatures ?? []).length } : null,
  });
  const stages = [['entity', '1. Profile'], ['statutory', '2. Compliance'], ['financials', '3. Financials'], ['documents', '4. Documents'], ['verification', '5. Signed verification']] as const;
  return <div className="grid gap-4">
    <Panel title="Funding Readiness & Compliance Pipeline" actions={<Pill tone={res.readyForFunding ? 'success' : 'warning'}>{res.readinessScore}% ready</Pill>}>
      <div className="h-2 w-full overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${res.readinessScore}%` }} /></div>
      <p className="mt-2 text-sm text-muted-foreground">{res.readyForFunding ? 'All required checks are complete — you are ready to apply for funding.' : `${res.requiredComplete} of ${res.requiredTotal} required checks complete. The dashboard lists what is still missing below.`}</p>
    </Panel>
    {stages.map(([key, label]) => <Panel key={key} title={label}>
      <div className="grid gap-2">{res.items.filter(i => i.stage === key).map(i => <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3 text-sm">
        <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><b>{i.label}</b><Pill tone={i.status === 'complete' ? 'success' : i.status === 'in_progress' ? 'info' : i.required ? 'danger' : 'muted'}>{i.status === 'complete' ? 'Done' : i.status === 'in_progress' ? 'In progress' : i.required ? 'Missing' : 'Optional'}</Pill></div><p className="text-xs text-muted-foreground">{i.detail}</p></div>
        {i.status !== 'complete' && i.actionTarget && <Button size="sm" variant="outline" onClick={() => goTo(i.actionTarget!)}>{i.actionLabel}</Button>}
      </div>)}</div>
    </Panel>)}
  </div>;
}

export function ValuationCalculator({ uid }: { uid: string }) {
  const qc = useQueryClient();
  const q = useMyData(uid);
  const [f, setF] = useState<ValuationInput>(blank);
  const [auto, setAuto] = useState<Set<string>>(new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (loaded || !q.data) return;
    const { client: c, funding: fd, reports } = q.data;
    const editable = reports.find(r => r.status === 'draft' || r.status === 'revision_requested');
    const filled = new Set<string>();
    const next = blank();
    if (c) {
      if (c.name) { next.companyName = c.name; filled.add('companyName'); }
      next.entityKind = c.kind === 'business' ? 'business' : 'startup'; filled.add('entityKind');
      if (c.category) { next.category = c.category; filled.add('category'); }
      if (c.sector) { next.sector = c.sector; filled.add('sector'); }
      if (c.cin) { next.hasCinOrReg = true; filled.add('hasCinOrReg'); }
      if (c.gst) { next.hasGst = true; filled.add('hasGst'); }
    }
    if (fd) {
      if (!next.companyName && fd.startup_name) { next.companyName = fd.startup_name; filled.add('companyName'); }
      if (!next.sector && fd.industry) { next.sector = fd.industry; filled.add('sector'); }
      if (Number(fd.funding_required) > 0) { next.fundingAsk = Number(fd.funding_required); filled.add('fundingAsk'); }
    }
    if (!next.category) next.category = defaultCategoryForKind(next.entityKind);
    if (editable) { Object.assign(next, editable.inputs); setEditingId(editable.id); }
    setF(next); setAuto(filled); setLoaded(true);
  }, [q.data, loaded]);

  const calc = useMemo(() => { try { return { v: computeValuation(f), err: '' }; } catch (e) { return { v: null, err: e instanceof Error ? e.message : 'Check values' }; } }, [f]);
  const setN = (k: keyof ValuationInput) => (e: { target: { value: string } }) => setF(p => ({ ...p, [k]: Number(e.target.value) || 0 }));
  const tag = (k: string) => auto.has(k) ? <span className="ml-1 rounded bg-primary/15 px-1.5 text-[10px] font-semibold text-primary">Auto-filled</span> : null;

  const save = async (): Promise<string | null> => {
    if (!calc.v) { toast.error(calc.err); return null; }
    setBusy(true);
    const row = {
      owner_user_id: uid, client_id: q.data?.client?.id ?? null, funding_id: q.data?.funding?.id ?? null, company_name: f.companyName.trim(),
      entity_kind: f.entityKind, category: f.category, sector: f.sector, inputs: f, balance_sheet: calc.v.balanceSheet, valuation_result: calc.v,
      calculated_valuation: calc.v.recommendedValuation, recommended_min: calc.v.rangeMin, recommended_max: calc.v.rangeMax,
    };
    const res = editingId ? await db.from('startup_valuation_reports').update(row).eq('id', editingId).select('id').single() : await db.from('startup_valuation_reports').insert({ ...row, status: 'draft' }).select('id').single();
    setBusy(false);
    if (res.error) { toast.error(res.error.message); return null; }
    setEditingId(res.data.id); await qc.invalidateQueries({ queryKey: ['valuation-calc', uid] }); toast.success('Valuation Sheet saved.');
    return res.data.id as string;
  };

  const requestVerify = async () => {
    const id = await save(); if (!id) return;
    const { error } = await db.rpc('valuation_report_request_verification', { _report_id: id });
    if (error) { toast.error(error.message); return; }
    setEditingId(null); await qc.invalidateQueries({ queryKey: ['valuation-calc', uid] });
    toast.success('Verification request sent to RM, Jury and Admin.');
  };

  if (q.isPending) return <Loading />;
  const reports = q.data?.reports ?? [];
  const cats = categoriesForKind(f.entityKind);
  const groups = ['Assets', 'Liabilities', 'Equity', 'Profit & Loss', 'Funding'];

  return <div className="grid gap-5">
    <Panel title="Valuation Calculator & Balance Sheet Builder" actions={editingId ? <Pill tone="info">Editing saved draft</Pill> : <Pill tone="muted">New sheet</Pill>}>
      <p className="mb-4 text-sm text-muted-foreground">Fields marked <b>Auto-filled</b> come from your company profile and funding profile. Answer the remaining questions — your Balance Sheet, P&L and Valuation Sheet are built automatically.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Company name">{tag('companyName')}<input className={inputCls} value={f.companyName} onChange={e => setF(p => ({ ...p, companyName: e.target.value }))} /></Field>
        <Field label="Type">{tag('entityKind')}<select className={inputCls} value={f.entityKind} onChange={e => { const k = e.target.value as 'startup' | 'business'; setF(p => ({ ...p, entityKind: k, category: defaultCategoryForKind(k) })); }}><option value="startup">Startup</option><option value="business">Business</option></select></Field>
        <Field label="Category">{tag('category')}<select className={inputCls} value={f.category} onChange={e => setF(p => ({ ...p, category: e.target.value }))}>{cats.map(c => <option key={c} value={c}>{categoryLabels[c]}</option>)}</select></Field>
        <Field label="Sector">{tag('sector')}<input className={inputCls} value={f.sector} onChange={e => setF(p => ({ ...p, sector: e.target.value }))} placeholder="e.g. AgriTech, SaaS" /></Field>
        <Field label="Balance sheet date"><input className={inputCls} type="date" value={f.asOfDate} onChange={e => setF(p => ({ ...p, asOfDate: e.target.value }))} /></Field>
      </div>
      <div className="mt-3 flex flex-wrap gap-4 text-sm">{([['hasCinOrReg', 'Company registered (CIN/LLPIN/Udyam)'], ['hasGst', 'GST registered'], ['hasDpiit', 'DPIIT recognised'], ['hasUdyam', 'Udyam / MSME']] as const).map(([k, l]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={f[k]} onChange={e => setF(p => ({ ...p, [k]: e.target.checked }))} />{l}{tag(k)}</label>)}</div>
    </Panel>

    {groups.map(g => <Panel key={g} title={g}><div className="grid gap-3 sm:grid-cols-2">{moneyQuestions.filter(m => m[2] === g).map(([k, label]) => <Field key={k} label={label}>{tag(k)}<input className={inputCls} type="number" min={0} value={Number(f[k]) || ''} onChange={setN(k)} placeholder="0" /></Field>)}</div></Panel>)}

    {f.entityKind === 'startup' && <Panel title="Quick startup questions (1 = low, 5 = high)"><div className="grid gap-3 sm:grid-cols-2">{ratingQuestions.map(([k, label]) => <Field key={k} label={label}><select className={inputCls} value={Number(f[k])} onChange={setN(k)}>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}</select></Field>)}</div></Panel>}

    {calc.err ? <Panel title="Check your answers"><p role="alert" className="text-sm text-destructive">{calc.err}</p></Panel> : calc.v && <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="dash-card p-4"><p className="text-xs text-muted-foreground">Recommended valuation</p><p className="mt-1 text-xl font-bold text-primary">{rupee(calc.v.recommendedValuation)}</p></div>
        <div className="dash-card p-4"><p className="text-xs text-muted-foreground">Range</p><p className="mt-1 text-base font-bold">{rupee(calc.v.rangeMin)} – {rupee(calc.v.rangeMax)}</p></div>
        <div className="dash-card p-4"><p className="text-xs text-muted-foreground">Confidence</p><p className="mt-1 text-xl font-bold">{calc.v.confidence}</p></div>
        <div className="dash-card p-4"><p className="text-xs text-muted-foreground">Dilution at your ask</p><p className="mt-1 text-xl font-bold">{calc.v.impliedDilutionPct !== null ? `${calc.v.impliedDilutionPct}%` : '—'}</p></div>
      </div>
      <Panel title="How the valuation was calculated">
        <div className="grid gap-2">{calc.v.methods.map(m => <div key={m.id} className="rounded-md border border-border p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><b>{m.name}</b><span><Pill tone="info">{m.weight}% weight</Pill> <b className="ml-1">{rupee(m.value)}</b></span></div><p className="mt-1 text-xs text-muted-foreground">{m.formula}</p><p className="text-xs text-muted-foreground">{m.rationale}</p></div>)}</div>
      </Panel>
      <Panel title="Balance Sheet (auto-generated)" actions={<Pill tone={calc.v.balanceSheet.balanced ? 'success' : 'danger'}>{calc.v.balanceSheet.balanced ? 'Balanced' : 'Not balanced'}</Pill>}>
        <div className="grid gap-2 text-sm sm:grid-cols-3">
          {([['Total assets', calc.v.balanceSheet.totalAssets], ['Total liabilities', calc.v.balanceSheet.totalLiabilities], ['Net worth (equity)', calc.v.balanceSheet.totalEquity], ['Gross profit', calc.v.balanceSheet.grossProfit], ['EBITDA', calc.v.balanceSheet.ebitda], ['Reserves & surplus', calc.v.balanceSheet.reservesAndSurplus]] as const).map(([l, v]) => <div key={l} className="rounded-md border border-border p-2"><p className="text-xs text-muted-foreground">{l}</p><p className="font-bold">{rupee(v)}</p></div>)}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Current ratio: {calc.v.balanceSheet.currentRatio ?? '—'} · Debt/Equity: {calc.v.balanceSheet.debtToEquity ?? '—'} · Cash runway: {calc.v.balanceSheet.runwayMonths !== null ? `${calc.v.balanceSheet.runwayMonths} months` : '—'}</p>
      </Panel>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} variant="outline" onClick={() => void save()}><Calculator className="size-4" />Save draft</Button>
        <Button disabled={busy} variant="outline" onClick={() => void downloadBalanceSheetPdf(f.companyName, f.entityKind, f.category, f, calc.v!.balanceSheet)}><FileSpreadsheet className="size-4" />Balance Sheet PDF</Button>
        <Button disabled={busy} variant="outline" onClick={() => void downloadValuationSheetPdf({ reportCode: 'DRAFT', status: 'draft', input: f, summary: calc.v!, signatures: [] })}><Download className="size-4" />Valuation Sheet PDF</Button>
        <Button disabled={busy} onClick={() => void requestVerify()}><Send className="size-4" />Request verification (RM, Jury & Admin)</Button>
      </div>
    </>}

    <Panel title={`My valuation sheets (${reports.length})`}>
      {!reports.length ? <Empty>No valuation sheets yet.</Empty> : <div className="grid gap-3">{reports.map(r => <article key={r.id} className="rounded-md border border-border p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><b>{r.report_code}</b> · {r.company_name} <Pill tone={statusTone(r.status)}>{r.status.replaceAll('_', ' ')}</Pill></div><b>{rupee(r.verified_valuation ?? r.calculated_valuation)}</b></div>
        {r.verifier_notes && <p className="mt-1 text-xs"><b>Reviewer note:</b> {r.verifier_notes}</p>}
        {(r.signatures ?? []).length > 0 && <div className="mt-2 flex flex-wrap gap-2">{r.signatures.map(s => <Pill key={s.verification_hash} tone={s.decision === 'verified' ? 'success' : 'warning'}><ShieldCheck className="mr-1 inline size-3" />{s.signer_name} ({s.role.toUpperCase()}) · {s.decision.replaceAll('_', ' ')}</Pill>)}</div>}
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => { try { void downloadValuationSheetPdf({ reportCode: r.report_code, status: r.status, verifiedValuation: r.verified_valuation, input: { ...blank(), ...r.inputs } as ValuationInput, summary: computeValuation({ ...blank(), ...r.inputs } as ValuationInput), signatures: r.signatures ?? [] }); } catch { toast.error('PDF could not be built'); } }}><Download className="size-3.5" />{r.status === 'verified' ? 'Signed Valuation PDF' : 'PDF'}</Button>
          {r.status === 'verified' && <Pill tone="success"><CheckCircle2 className="mr-1 inline size-3" />Verified</Pill>}
        </div>
      </article>)}</div>}
    </Panel>
  </div>;
}