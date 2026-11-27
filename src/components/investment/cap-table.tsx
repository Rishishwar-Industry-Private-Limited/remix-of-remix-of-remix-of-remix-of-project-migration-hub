import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Empty, Field, Loading, Panel, Table, inputCls } from '@/components/work/common';
import { capTableSummary, type CapHolder } from '@/lib/investment/cap-table';
import { investmentDb as db, investmentMoney as money, investmentRows as rows } from './data';

type Row = CapHolder & { id?: string };
const editableStatuses = ['draft', 'information_required', 'rejected'];

export function StartupCapTable({ fundingId, status, proposedValuation, fundingRequired }: { fundingId: string; status: string; proposedValuation: number; fundingRequired: number }) {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ['investment', 'cap-table', fundingId], queryFn: () => rows<Row>(db.from('inv_cap_table_entries').select('*').eq('funding_id', fundingId).order('created_at')) });
  const [draft, setDraft] = useState<Row[] | null>(null);
  const [preMoney, setPreMoney] = useState(String(Math.max(0, proposedValuation - fundingRequired)));
  const [investment, setInvestment] = useState(String(fundingRequired));
  const [busy, setBusy] = useState(false);
  const list = draft ?? query.data ?? [];
  const editable = editableStatuses.includes(status);
  const summary = useMemo(() => { try { return capTableSummary(list, Number(preMoney), Number(investment)); } catch { return null; } }, [list, preMoney, investment]);
  const update = (index: number, patch: Partial<Row>) => setDraft(list.map((row, i) => i === index ? { ...row, ...patch } : row));
  const save = async () => {
    if (!summary) { toast.error('Add valid shareholders and positive shares'); return; }
    setBusy(true);
    const { error } = await db.rpc('inv_save_cap_table', { _funding: fundingId, _entries: list.map(({ holder_name, holder_type, shares }) => ({ holder_name, holder_type, shares: Number(shares) })) });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success('Cap table saved'); setDraft(null); await qc.invalidateQueries({ queryKey: ['investment', 'cap-table', fundingId] });
  };
  if (query.isLoading) return <Loading />;
  return <div className="grid gap-4">
    <Panel title="Current shareholding" actions={editable ? <Button size="sm" variant="outline" onClick={() => setDraft([...list, { holder_name: '', holder_type: 'founder', shares: 0 }])}><Plus className="size-4" />Add holder</Button> : undefined}>
      {!editable && <p className="mb-3 text-xs text-muted-foreground">The saved cap table is locked during review. Ask RM for information-required status to make changes.</p>}
      {list.length === 0 ? <Empty>No cap table saved yet. Add founders, team, ESOP and existing investors.</Empty> : <div className="grid gap-3">{list.map((holder, index) => <div key={holder.id ?? index} className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-[1fr_160px_140px_auto]"><Field label="Shareholder"><input disabled={!editable} className={inputCls} value={holder.holder_name} onChange={event => update(index, { holder_name: event.target.value })} /></Field><Field label="Type"><select disabled={!editable} className={inputCls} value={holder.holder_type} onChange={event => update(index, { holder_type: event.target.value as Row['holder_type'] })}>{['founder', 'team', 'esop', 'investor', 'other'].map(type => <option key={type} value={type}>{type}</option>)}</select></Field><Field label="Shares"><input disabled={!editable} type="number" min="0" className={inputCls} value={String(holder.shares)} onChange={event => update(index, { shares: Number(event.target.value) })} /></Field>{editable && <Button aria-label={`Remove ${holder.holder_name || 'shareholder'}`} variant="ghost" size="icon" className="self-end" onClick={() => setDraft(list.filter((_, i) => i !== index))}><Trash2 className="size-4" /></Button>}</div>)}</div>}
      {editable && list.length > 0 && <Button className="mt-4" disabled={busy || !summary} onClick={() => void save()}><Save className="size-4" />{busy ? 'Saving…' : 'Save cap table'}</Button>}
    </Panel>
    <Panel title="Dilution calculator"><div className="grid gap-3 sm:grid-cols-2"><Field label="Pre-money valuation (₹)"><input type="number" min="0" className={inputCls} value={preMoney} onChange={event => setPreMoney(event.target.value)} /></Field><Field label="New investment (₹)"><input type="number" min="0" className={inputCls} value={investment} onChange={event => setInvestment(event.target.value)} /></Field></div>{summary ? <><div className="mt-4 grid gap-3 sm:grid-cols-3"><div className="dash-card p-4"><p className="text-xs text-muted-foreground">Post-money valuation</p><p className="mt-1 text-xl font-bold">{money(summary.postMoney)}</p></div><div className="dash-card p-4"><p className="text-xs text-muted-foreground">New investor ownership</p><p className="mt-1 text-xl font-bold">{summary.investorPercent.toFixed(2)}%</p></div><div className="dash-card p-4"><p className="text-xs text-muted-foreground">Total existing shares</p><p className="mt-1 text-xl font-bold">{summary.totalShares.toLocaleString('en-IN')}</p></div></div><div className="mt-4"><Table head={['Shareholder', 'Current %', 'After investment %']} exportName="startup-dilution">{summary.holders.map(holder => <tr key={holder.holder_name}><td>{holder.holder_name}</td><td>{holder.currentPercent.toFixed(2)}%</td><td>{holder.dilutedPercent.toFixed(2)}%</td></tr>)}<tr><td>New investor</td><td>—</td><td>{summary.investorPercent.toFixed(2)}%</td></tr></Table></div></> : <p className="mt-3 text-sm text-muted-foreground">Enter a valid cap table, valuation and investment to calculate dilution.</p>}<p className="mt-3 text-xs text-muted-foreground">Illustrative ownership maths only; actual share issuance, rights and dilution depend on executed legal documents.</p></Panel>
  </div>;
}
