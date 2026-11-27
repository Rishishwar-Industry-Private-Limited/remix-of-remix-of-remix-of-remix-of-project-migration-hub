import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Copy, Download, FileCheck2, ShieldAlert } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { areaCls, Field, inputCls, Panel, Pill } from '@/components/work/common';
import {
  antiDilutionLabels,
  boardLabels,
  buildTermSheetClauses,
  calculateTermSheet,
  instrumentLabels,
  liquidationLabels,
  termSheetPlainText,
  vestingLabels,
  type AntiDilutionType,
  type BoardStructure,
  type InstrumentType,
  type LiquidationPref,
  type TermSheetInput,
  type VestingSchedule,
} from '@/lib/investment/term-sheet';
import { downloadTermSheetPdf } from '@/lib/investment/term-sheet-pdf';

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

const defaultInput = (): TermSheetInput => ({
  companyName: '',
  founders: '',
  investorLabel: 'Lead Investor / RILOYD Syndicate',
  roundName: 'Seed Round',
  investmentAmount: 5_000_000,
  preMoneyValuation: 25_000_000,
  existingShares: 100_000,
  esopPoolPercent: 10,
  instrument: 'ccps',
  liquidationPref: '1x_non_participating',
  antiDilution: 'broad_weighted',
  vesting: '4yr_1yr_cliff',
  boardStructure: 'founder_majority',
  exclusivityDays: 30,
  proRataRights: true,
  informationRights: true,
  dragAlong: true,
  jurisdictionCity: 'New Delhi',
  date: new Date().toISOString().slice(0, 10),
  specialConditions: '',
});

export function TermSheetBuilder({ uid }: { uid: string }) {
  const [f, setF] = useState<TermSheetInput>(defaultInput);
  const [prefilled, setPrefilled] = useState(false);
  const [exporting, setExporting] = useState(false);

  const seed = useQuery({
    queryKey: ['term-sheet-prefill', uid],
    queryFn: async () => {
      const [{ data: client }, { data: funding }] = await Promise.all([
        supabase.from('venture_clients').select('name, founder_name, city').eq('owner_user_id', uid).maybeSingle(),
        supabase.from('inv_funding').select('startup_name, funding_required, proposed_valuation, stage, location').eq('owner_user_id', uid).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      ]);
      return { client, funding };
    },
  });

  useEffect(() => {
    if (prefilled || !seed.data) return;
    const { client, funding } = seed.data;
    if (!client && !funding) return;
    setF(prev => ({
      ...prev,
      companyName: funding?.startup_name || client?.name || prev.companyName,
      founders: client?.founder_name || prev.founders,
      roundName: funding?.stage ? `${funding.stage} Round` : prev.roundName,
      investmentAmount: Number(funding?.funding_required) > 0 ? Number(funding?.funding_required) : prev.investmentAmount,
      preMoneyValuation: Number(funding?.proposed_valuation) > 0 ? Number(funding?.proposed_valuation) : prev.preMoneyValuation,
      jurisdictionCity: funding?.location || client?.city || prev.jurisdictionCity,
    }));
    setPrefilled(true);
  }, [seed.data, prefilled]);

  const calc = useMemo(() => {
    try {
      const metrics = calculateTermSheet(f);
      return { metrics, clauses: buildTermSheetClauses(f, metrics), error: '' };
    } catch (e) {
      return { metrics: null, clauses: [], error: e instanceof Error ? e.message : 'Check numbers.' };
    }
  }, [f]);

  const setNum = (k: 'investmentAmount' | 'preMoneyValuation' | 'existingShares' | 'esopPoolPercent' | 'exclusivityDays') => (e: { target: { value: string } }) => setF(p => ({ ...p, [k]: Number(e.target.value) }));
  const setStr = <K extends keyof TermSheetInput>(k: K) => (e: { target: { value: string } }) => setF(p => ({ ...p, [k]: e.target.value }));

  const handleDownload = async () => {
    if (!calc.metrics) { toast.error(calc.error || 'Fix term sheet values first'); return; }
    setExporting(true);
    try {
      await downloadTermSheetPdf(f, calc.metrics);
      toast.success('Indicative Term Sheet PDF downloaded.');
    } catch {
      toast.error('PDF could not be generated. Please try again.');
    } finally {
      setExporting(false);
    }
  };

  const handleCopy = async () => {
    if (!calc.metrics) return;
    try {
      await navigator.clipboard.writeText(termSheetPlainText(f, calc.metrics));
      toast.success('Term Sheet text copied.');
    } catch {
      toast.error('Could not copy to clipboard.');
    }
  };

  const ratingTone = calc.metrics?.friendliness.rating === 'founder_friendly' ? 'success' : calc.metrics?.friendliness.rating === 'balanced' ? 'warning' : 'danger';
  const ratingLabel = calc.metrics?.friendliness.rating === 'founder_friendly' ? 'Founder-Friendly' : calc.metrics?.friendliness.rating === 'balanced' ? 'Balanced Terms' : 'Investor-Heavy';

  return (
    <div className="grid gap-5 lg:grid-cols-[1.05fr_1fr]">
      <Panel title="Live Term-Sheet Builder">
        <p className="mb-4 text-xs text-muted-foreground">Configure your round valuation, instrument and key investor rights. Preview and PDF update live.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Company / Startup Name"><input className={inputCls} value={f.companyName} onChange={setStr('companyName')} placeholder="e.g. AgroNext Pvt Ltd" /></Field>
          <Field label="Founder(s)"><input className={inputCls} value={f.founders} onChange={setStr('founders')} placeholder="e.g. Aarav Sharma" /></Field>
          <Field label="Investor / Syndicate Label"><input className={inputCls} value={f.investorLabel} onChange={setStr('investorLabel')} /></Field>
          <Field label="Round Name"><input className={inputCls} value={f.roundName} onChange={setStr('roundName')} /></Field>
          <Field label="Investment Amount (₹)"><input className={inputCls} type="number" min={1} value={f.investmentAmount} onChange={setNum('investmentAmount')} /></Field>
          <Field label="Pre-Money Valuation (₹)"><input className={inputCls} type="number" min={1} value={f.preMoneyValuation} onChange={setNum('preMoneyValuation')} /></Field>
          <Field label="Existing Shares"><input className={inputCls} type="number" min={1} value={f.existingShares} onChange={setNum('existingShares')} /></Field>
          <Field label="Pre-Money ESOP Pool (%)"><input className={inputCls} type="number" min={0} max={49} step={0.5} value={f.esopPoolPercent} onChange={setNum('esopPoolPercent')} /></Field>
          <Field label="Security Instrument">
            <select className={inputCls} value={f.instrument} onChange={e => setF(p => ({ ...p, instrument: e.target.value as InstrumentType }))}>
              {Object.entries(instrumentLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Liquidation Preference">
            <select className={inputCls} value={f.liquidationPref} onChange={e => setF(p => ({ ...p, liquidationPref: e.target.value as LiquidationPref }))}>
              {Object.entries(liquidationLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Anti-Dilution Protection">
            <select className={inputCls} value={f.antiDilution} onChange={e => setF(p => ({ ...p, antiDilution: e.target.value as AntiDilutionType }))}>
              {Object.entries(antiDilutionLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Founder Reverse Vesting">
            <select className={inputCls} value={f.vesting} onChange={e => setF(p => ({ ...p, vesting: e.target.value as VestingSchedule }))}>
              {Object.entries(vestingLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Board Composition">
            <select className={inputCls} value={f.boardStructure} onChange={e => setF(p => ({ ...p, boardStructure: e.target.value as BoardStructure }))}>
              {Object.entries(boardLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Exclusivity / No-Shop (Days)"><input className={inputCls} type="number" min={0} max={180} value={f.exclusivityDays} onChange={setNum('exclusivityDays')} /></Field>
          <Field label="Arbitration / Jurisdiction City"><input className={inputCls} value={f.jurisdictionCity} onChange={setStr('jurisdictionCity')} /></Field>
          <Field label="Term Sheet Date"><input className={inputCls} type="date" value={f.date} onChange={setStr('date')} /></Field>
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-sm">
          {([['proRataRights', 'Pro-rata rights'], ['informationRights', 'Monthly MIS & Info rights'], ['dragAlong', 'Drag-Along / Tag-Along']] as const).map(([k, lbl]) => (
            <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={f[k]} onChange={e => setF(p => ({ ...p, [k]: e.target.checked }))} />{lbl}</label>
          ))}
        </div>
        <div className="mt-3">
          <Field label="Special conditions / tranches (optional)">
            <textarea rows={2} className={areaCls} value={f.specialConditions} onChange={setStr('specialConditions')} placeholder="e.g. Second tranche released upon reaching ₹10L MRR" />
          </Field>
        </div>
      </Panel>

      <div className="grid content-start gap-4">
        {calc.error ? (
          <Panel title="Check Term Sheet inputs"><p role="alert" className="text-sm text-destructive">{calc.error}</p></Panel>
        ) : calc.metrics && (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="dash-card p-3"><p className="text-[11px] text-muted-foreground">Post-Money Valuation</p><p className="mt-1 text-base font-bold">{inr(calc.metrics.postMoney)}</p></div>
              <div className="dash-card p-3"><p className="text-[11px] text-muted-foreground">Investor Equity</p><p className="mt-1 text-base font-bold text-primary">{calc.metrics.investorEquityPercent.toFixed(2)}%</p></div>
              <div className="dash-card p-3"><p className="text-[11px] text-muted-foreground">Founders Post-Round</p><p className="mt-1 text-base font-bold">{calc.metrics.foundersPostPercent.toFixed(2)}%</p></div>
              <div className="dash-card p-3"><p className="text-[11px] text-muted-foreground">ESOP Pool</p><p className="mt-1 text-base font-bold">{calc.metrics.esopPoolPercent.toFixed(1)}%</p></div>
              <div className="dash-card p-3"><p className="text-[11px] text-muted-foreground">Est. Price / Share</p><p className="mt-1 text-base font-bold">₹{calc.metrics.pricePerShare.toFixed(2)}</p></div>
              <div className="dash-card p-3"><p className="text-[11px] text-muted-foreground">New Investor Shares</p><p className="mt-1 text-base font-bold">{calc.metrics.newInvestorShares.toLocaleString('en-IN')}</p></div>
            </div>

            <Panel title="Founder Risk Check" actions={<Pill tone={ratingTone}>{calc.metrics.friendliness.rating === 'founder_friendly' ? <FileCheck2 className="mr-1 inline size-3" /> : <ShieldAlert className="mr-1 inline size-3" />}{ratingLabel}</Pill>}>
              <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                {calc.metrics.friendliness.notes.map((n, i) => <li key={i}>{n}</li>)}
              </ul>
            </Panel>

            <Panel
              title="Live Indicative Term Sheet Preview"
              actions={
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => void handleCopy()}><Copy className="size-3.5" />Copy</Button>
                  <Button size="sm" disabled={exporting} onClick={() => void handleDownload()}><Download className="size-3.5" />{exporting ? 'Exporting…' : 'Download PDF'}</Button>
                </div>
              }
            >
              <div className="max-h-[460px] space-y-3 overflow-y-auto pr-1 text-xs leading-relaxed">
                {calc.clauses.map(c => (
                  <div key={c.title} className="border-b border-border pb-2.5 last:border-b-0">
                    <p className="font-bold text-foreground">{c.title}</p>
                    <p className="mt-0.5 text-muted-foreground">{c.body}</p>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[11px] text-muted-foreground">Non-binding indicative summary for discussion purposes only. Review with legal counsel before execution.</p>
            </Panel>
          </>
        )}
      </div>
    </div>
  );
}