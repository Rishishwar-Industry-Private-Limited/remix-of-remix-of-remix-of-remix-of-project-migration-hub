import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Download, Eraser, PenLine } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { areaCls, Empty, ErrorNote, Field, inputCls, Loading, Panel, Pill } from '@/components/work/common';
import { computeValuation, type ValuationInput } from '@/lib/investment/valuation-engine';
import { downloadValuationSheetPdf } from '@/lib/investment/valuation-pdf';
import { rupee, statusTone, type ValuationReport } from './valuation-calculator';

const db = supabase as unknown as { from: (t: string) => any; rpc: (f: string, a?: object) => any };
type Role = 'rm' | 'jury' | 'admin';
const roleLabel: Record<Role, string> = { rm: 'RM', jury: 'Jury', admin: 'Admin' };

function SignaturePad({ onChange }: { onChange: (dataUrl: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const has = useRef(false);
  useEffect(() => { const c = ref.current; const ctx = c?.getContext('2d'); if (c && ctx) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height); } }, []);
  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => { const c = ref.current!; const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * (c.width / r.width), (e.clientY - r.top) * (c.height / r.height)] as const; };
  const start = (e: React.PointerEvent<HTMLCanvasElement>) => { const ctx = ref.current?.getContext('2d'); if (!ctx) return; drawing.current = true; const [x, y] = pos(e); ctx.beginPath(); ctx.moveTo(x, y); ref.current!.setPointerCapture(e.pointerId); };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => { if (!drawing.current) return; const ctx = ref.current!.getContext('2d')!; const [x, y] = pos(e); ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.strokeStyle = '#111827'; ctx.lineTo(x, y); ctx.stroke(); has.current = true; };
  const end = () => { if (!drawing.current) return; drawing.current = false; if (has.current) onChange(ref.current!.toDataURL('image/png')); };
  const clear = () => { const c = ref.current; const ctx = c?.getContext('2d'); if (c && ctx) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height); has.current = false; onChange(''); } };
  return <div>
    <canvas ref={ref} width={480} height={150} aria-label="Signature pad" className="w-full max-w-[480px] touch-none rounded-md border border-border bg-card" onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerLeave={end} />
    <Button type="button" size="sm" variant="ghost" className="mt-1" onClick={clear}><Eraser className="size-3.5" />Clear signature</Button>
  </div>;
}

export function ValuationVerificationDesk({ uid, roles }: { uid: string; roles: Role[] }) {
  const qc = useQueryClient();
  const [filter, setFilter] = useState('pending');
  const [openId, setOpenId] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ['valuation-verify', uid],
    queryFn: async () => { const { data, error } = await db.from('startup_valuation_reports').select('*').neq('status', 'draft').order('updated_at', { ascending: false }); if (error) throw error; return (data ?? []) as ValuationReport[]; },
  });
  if (list.isPending) return <Loading />;
  if (list.error) return <ErrorNote error={list.error} />;
  const rowsAll = list.data ?? [];
  const rowsShown = rowsAll.filter(r => filter === 'all' ? true : filter === 'pending' ? ['verification_requested', 'under_review'].includes(r.status) : r.status === filter);
  const open = rowsAll.find(r => r.id === openId);
  return <div className="grid gap-5">
    <Panel title="Valuation verification requests" actions={<select aria-label="Filter" className={inputCls + ' !w-auto'} value={filter} onChange={e => setFilter(e.target.value)}><option value="pending">Awaiting review</option><option value="verified">Verified</option><option value="revision_requested">Revision requested</option><option value="rejected">Rejected</option><option value="all">All</option></select>}>
      {!rowsShown.length ? <Empty>No valuation sheets in this list.</Empty> : <div className="grid gap-2">{rowsShown.map(r => <button key={r.id} type="button" onClick={() => setOpenId(r.id)} className={`flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-left text-sm ${openId === r.id ? 'border-primary' : 'border-border'}`}>
        <span><b>{r.report_code}</b> · {r.company_name} <span className="text-xs text-muted-foreground">({r.entity_kind}, {r.sector || 'general'})</span></span>
        <span className="flex items-center gap-2"><b>{rupee(r.calculated_valuation)}</b><Pill tone={statusTone(r.status)}>{r.status.replaceAll('_', ' ')}</Pill><Pill tone="muted">{(r.signatures ?? []).length} signature(s)</Pill></span>
      </button>)}</div>}
    </Panel>
    {open && <ReviewPanel key={open.id} report={open} roles={roles} onDone={() => void qc.invalidateQueries({ queryKey: ['valuation-verify', uid] })} />}
  </div>;
}

function ReviewPanel({ report, roles, onDone }: { report: ValuationReport; roles: Role[]; onDone: () => void }) {
  const input = { ...report.inputs } as ValuationInput;
  let summary: ReturnType<typeof computeValuation> | null = null;
  try { summary = computeValuation(input); } catch { summary = null; }
  const [role, setRole] = useState<Role>(roles[0] ?? 'rm');
  const [amount, setAmount] = useState(String(Math.round(report.calculated_valuation)));
  const [name, setName] = useState('');
  const [desig, setDesig] = useState('');
  const [remarks, setRemarks] = useState('');
  const [sigImg, setSigImg] = useState('');
  const [busy, setBusy] = useState(false);
  const decide = async (decision: 'verified' | 'revision_requested' | 'rejected') => {
    if (name.trim().length < 2) { toast.error('Enter your full name for the signature.'); return; }
    if (decision === 'verified' && !sigImg) { toast.error('Draw your signature on the pad before verifying.'); return; }
    if (decision !== 'verified' && remarks.trim().length < 5) { toast.error('Write what needs to change.'); return; }
    setBusy(true);
    const { error } = await db.rpc('valuation_report_verify', { _report_id: report.id, _role: role, _decision: decision, _verified_valuation: Number(amount) || 0, _signer_name: name, _designation: desig, _remarks: remarks, _signature_text: name, _signature_image: sigImg });
    setBusy(false);
    if (error) toast.error(error.message); else { toast.success(decision === 'verified' ? 'Valuation verified and signed.' : 'Decision saved and startup notified.'); onDone(); }
  };
  return <Panel title={`Review ${report.report_code} · ${report.company_name}`} actions={<Button size="sm" variant="outline" disabled={!summary} onClick={() => summary && void downloadValuationSheetPdf({ reportCode: report.report_code, status: report.status, verifiedValuation: report.verified_valuation, input, summary, signatures: report.signatures ?? [] })}><Download className="size-3.5" />Valuation PDF</Button>}>
    {summary && <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2 text-sm lg:grid-cols-4">
        <div className="rounded-md border border-border p-2"><p className="text-xs text-muted-foreground">Calculated</p><b>{rupee(summary.recommendedValuation)}</b></div>
        <div className="rounded-md border border-border p-2"><p className="text-xs text-muted-foreground">Range</p><b>{rupee(summary.rangeMin)} – {rupee(summary.rangeMax)}</b></div>
        <div className="rounded-md border border-border p-2"><p className="text-xs text-muted-foreground">Revenue (12m)</p><b>{rupee(input.annualRevenue)}</b></div>
        <div className="rounded-md border border-border p-2"><p className="text-xs text-muted-foreground">Net worth</p><b>{rupee(summary.balanceSheet.totalEquity)}</b></div>
      </div>
      <div className="grid gap-1.5">{summary.methods.map(m => <p key={m.id} className="text-xs"><b>{m.name}</b> ({m.weight}%): {rupee(m.value)} — <span className="text-muted-foreground">{m.formula}</span></p>)}</div>
      <p className="text-xs text-muted-foreground">Compliance: CIN/Reg {input.hasCinOrReg ? '✓' : '✗'} · GST {input.hasGst ? '✓' : '✗'} · DPIIT {input.hasDpiit ? '✓' : '✗'} · Udyam {input.hasUdyam ? '✓' : '✗'} · Balance sheet {summary.balanceSheet.balanced ? 'balanced' : 'NOT balanced'}</p>
    </div>}
    {(report.signatures ?? []).length > 0 && <div className="mt-3 grid gap-2">{report.signatures.map(s => <div key={s.verification_hash} className="flex flex-wrap items-center gap-3 rounded-md border border-border p-2 text-xs">{s.signature_image ? <img src={s.signature_image} alt={`Signature of ${s.signer_name}`} className="h-10 rounded bg-card" /> : <i>{s.signature_text}</i>}<span><b>{s.signer_name}</b> ({s.role.toUpperCase()}) · {s.decision.replaceAll('_', ' ')} · {rupee(s.verified_valuation)} · {s.signed_at} · {s.verification_hash}</span></div>)}</div>}
    <div className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
      <Field label="Sign as"><select className={inputCls} value={role} onChange={e => setRole(e.target.value as Role)}>{roles.map(r => <option key={r} value={r}>{roleLabel[r]}</option>)}</select></Field>
      <Field label="Verified valuation (₹)"><input className={inputCls} type="number" value={amount} onChange={e => setAmount(e.target.value)} /></Field>
      <Field label="Your full name"><input className={inputCls} value={name} onChange={e => setName(e.target.value)} /></Field>
      <Field label="Designation"><input className={inputCls} value={desig} onChange={e => setDesig(e.target.value)} placeholder="e.g. Relationship Manager" /></Field>
    </div>
    <div className="mt-3"><Field label="Remarks"><textarea className={areaCls} value={remarks} onChange={e => setRemarks(e.target.value)} /></Field></div>
    <div className="mt-3"><p className="mb-1 text-sm font-medium"><PenLine className="mr-1 inline size-4" />Draw your signature</p><SignaturePad onChange={setSigImg} /></div>
    <div className="mt-3 flex flex-wrap gap-2">
      <Button disabled={busy} onClick={() => void decide('verified')}>Verify & sign</Button>
      <Button disabled={busy} variant="outline" onClick={() => void decide('revision_requested')}>Ask for revision</Button>
      <Button disabled={busy} variant="ghost" onClick={() => void decide('rejected')}>Reject</Button>
    </div>
  </Panel>;
}