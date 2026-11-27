import { useState, type ReactNode } from 'react';
import { ValuationVerificationDesk } from './valuation-verification-desk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Empty, ErrorNote, Field, Loading, Panel, Pill, Table, areaCls, inputCls } from '@/components/work/common';
import {
  RM_COMM_TEMPLATES,
  RM_DD_CATEGORIES,
  RM_ESCALATION_CATEGORIES,
  RM_TASK_STATUSES,
  RM_WORK_CATEGORIES,
  canRmPerformAction,
  isTaskOverdue,
  matchInvestorsForStartup,
  sortWorkQueue,
} from '@/lib/investment/rm-rules';
import { analyzeDueDiligenceNotes } from '@/lib/investment/dd-ai.functions';
import { formatDdRiskFlags, formatDdSummaryWithSteps, type DdRiskSummary } from '@/lib/investment/dd-ai-rules';
import { investmentDate, investmentDb as db, investmentMoney as money, investmentRows as rows, statusTone, type Bid, type InvestorProfile } from './data';

export const rmOpsItems = [
  ['ir-queue', 'RM Work Queue & Tasks'],
  ['ir-matching', 'Investor Matching & Circulation'],
  ['ir-jury', 'Valuation & Jury Management'],
  ['ir-val-verify', 'Valuation Sheet Verification'],
  ['ir-dd', 'Due Diligence & Legal Docs'],
  ['ir-post', 'Post-Investment Management'],
  ['ir-comms', 'RM Communication Center'],
  ['ir-escalations', 'RM Escalations'],
] as const;

type Funding = { id: string; startup_name: string; industry: string | null; stage: string | null; funding_required: number; status: string; verification_status: string; admin_approved: boolean };
type WorkItem = { id: string; task_code: string; title: string; category: string; startup_name: string | null; deal_code: string | null; priority: string; status: string; due_date: string | null; pending_reason: string | null; internal_notes: string | null };
type JuryReq = { id: string; funding_id: string | null; startup_name: string; source: string; evaluation_type: string; requested_tags: string[]; recommended_reason: string | null; startup_consent: boolean; priority: string; status: string; valuation_method: string | null; estimated_valuation: number | null; valuation_range: string | null; approved_tags: string[]; jury_queries: string | null; rm_response: string | null; created_at: string };
type DdCase = { id: string; funding_id: string | null; bid_id: string | null; deal_code: string | null; startup_name: string; category: string; reviewer_name: string | null; status: string; risk_flags: string | null; summary: string | null; updated_at: string };
type Escalation = { id: string; category: string; priority: string; deal_code: string | null; title: string; evidence_notes: string | null; target_team: string; status: string; resolution_notes: string | null; created_at: string };
type PostInv = { id: string; bid_id: string | null; deal_code: string; startup_name: string; investor_code: string | null; relationship_health: string; next_report_due: string | null; last_report_status: string; tranche_status: string; milestone_notes: string | null; follow_up_date: string | null };
type CommLog = { id: string; channel: string; template_key: string | null; deal_code: string | null; recipient_label: string; subject: string; body: string; scheduled_at: string | null; status: string; created_at: string };

function useQ<T>(key: unknown[], fn: () => Promise<T>, enabled = true) {
  return useQuery({ queryKey: ['rm-ops', ...key], queryFn: fn, enabled });
}
function Q<T>({ q, children }: { q: { data?: T | undefined; isLoading: boolean; error: unknown }; children: (d: T) => ReactNode }) {
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorNote error={q.error} />;
  return <>{children(q.data as T)}</>;
}
async function run(query: PromiseLike<{ error: unknown }>, msg: string, done?: () => void) {
  const { error } = await query;
  if (error) toast.error((error as { message?: string }).message ?? 'Could not save');
  else { toast.success(msg); done?.(); }
}

export function RmOperationsDesk({ uid, section, isAdmin = false }: { uid: string; section: string; isAdmin?: boolean }) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ['rm-ops'] });
  const today = new Date().toISOString().slice(0, 10);

  const funding = useQ<Funding[]>(['funding'], () => rows(db.from('inv_funding').select('id,startup_name,industry,stage,funding_required,status,verification_status,admin_approved').order('updated_at', { ascending: false })));
  const investors = useQ<InvestorProfile[]>(['investors'], () => rows(db.from('inv_investors').select('*').order('created_at', { ascending: false })), section === 'ir-matching');
  const bids = useQ<Bid[]>(['bids'], () => rows(db.from('inv_bids').select('*').order('updated_at', { ascending: false })), ['ir-dd', 'ir-post', 'ir-escalations', 'ir-comms'].includes(section));
  const workItems = useQ<WorkItem[]>(['work-items'], () => rows(db.from('rm_work_items').select('*').order('created_at', { ascending: false })), section === 'ir-queue');
  const juryReqs = useQ<JuryReq[]>(['jury-reqs'], () => rows(db.from('rm_jury_requests').select('*').order('created_at', { ascending: false })), section === 'ir-jury');
  const ddCases = useQ<DdCase[]>(['dd-cases'], () => rows(db.from('rm_due_diligence').select('*').order('updated_at', { ascending: false })), section === 'ir-dd');
  const escalations = useQ<Escalation[]>(['escalations'], () => rows(db.from('rm_escalations').select('*').order('created_at', { ascending: false })), section === 'ir-escalations');
  const postInvs = useQ<PostInv[]>(['post-inv'], () => rows(db.from('rm_post_investment').select('*').order('updated_at', { ascending: false })), section === 'ir-post');
  const comms = useQ<CommLog[]>(['comms'], () => rows(db.from('rm_communications').select('*').order('created_at', { ascending: false }).limit(200)), ['ir-comms', 'ir-matching'].includes(section));

  const [taskForm, setTaskForm] = useState({ title: '', category: 'offer_review', startup_name: '', deal_code: '', priority: 'high', due_date: today, internal_notes: '' });
  const [matchFundingId, setMatchFundingId] = useState('');
  const [juryForm, setJuryForm] = useState({ funding_id: '', evaluation_type: 'valuation_and_tagging', requested_tags: 'Business Potential, Market Readiness', recommended_reason: '', startup_consent: true, priority: 'medium' });
  const [ddForm, setDdForm] = useState({ startup_name: '', deal_code: '', category: 'business', reviewer_name: '', risk_flags: '', summary: '' });
  const [ddAiNotes, setDdAiNotes] = useState('');
  const [ddAiBusy, setDdAiBusy] = useState(false);
  const [ddAiResult, setDdAiResult] = useState<DdRiskSummary | null>(null);
  const runDdAnalysis = useServerFn(analyzeDueDiligenceNotes);
  const [escForm, setEscForm] = useState({ category: 'incorrect_documents', priority: 'high', deal_code: '', title: '', evidence_notes: '', target_team: 'admin' });
  const [postForm, setPostForm] = useState({ deal_code: '', startup_name: '', investor_code: '', relationship_health: 'healthy', next_report_due: today, tranche_status: 'active', milestone_notes: '', follow_up_date: today });
  const [commForm, setCommForm] = useState({ channel: 'in_app', template_key: 'welcome', deal_code: '', recipient_label: '', subject: RM_COMM_TEMPLATES['welcome']?.subject ?? '', body: RM_COMM_TEMPLATES['welcome']?.body ?? '', scheduled_at: '' });

  const fs = funding.data ?? [];
  const bs = bids.data ?? [];

  if (section === 'ir-queue') {
    const sorted = sortWorkQueue(workItems.data ?? [], today);
    const overdueCount = sorted.filter((t) => isTaskOverdue(t.due_date, t.status, today)).length;
    return (
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="dash-card p-4"><p className="text-xs text-muted-foreground">Open RM Tasks</p><p className="mt-1 text-xl font-bold">{sorted.filter((t) => t.status !== 'completed' && t.status !== 'cancelled').length}</p></div>
          <div className="dash-card p-4"><p className="text-xs text-muted-foreground">Critical Priority</p><p className="mt-1 text-xl font-bold">{sorted.filter((t) => t.priority === 'critical' && t.status !== 'completed').length}</p></div>
          <div className="dash-card p-4"><p className="text-xs text-muted-foreground">Overdue</p><p className="mt-1 text-xl font-bold">{overdueCount}</p></div>
        </div>
        <Panel title="Add RM Work Queue Task">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Task Title"><input className={inputCls} value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} placeholder="e.g. Investor Offer Review" /></Field>
            <Field label="Category"><select className={inputCls} value={taskForm.category} onChange={(e) => setTaskForm({ ...taskForm, category: e.target.value })}>{RM_WORK_CATEGORIES.map((c) => <option key={c} value={c}>{c.replaceAll('_', ' ')}</option>)}</select></Field>
            <Field label="Priority"><select className={inputCls} value={taskForm.priority} onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></Field>
            <Field label="Startup Name"><input className={inputCls} value={taskForm.startup_name} onChange={(e) => setTaskForm({ ...taskForm, startup_name: e.target.value })} /></Field>
            <Field label="Deal ID (optional)"><input className={inputCls} value={taskForm.deal_code} onChange={(e) => setTaskForm({ ...taskForm, deal_code: e.target.value })} placeholder="DEAL-000001" /></Field>
            <Field label="Due Date"><input type="date" className={inputCls} value={taskForm.due_date} onChange={(e) => setTaskForm({ ...taskForm, due_date: e.target.value })} /></Field>
          </div>
          <div className="mt-3"><Button onClick={() => { if (!taskForm.title.trim()) { toast.error('Enter a task title'); return; } void run(db.from('rm_work_items').insert({ ...taskForm, title: taskForm.title.trim(), assigned_rm_id: uid, created_by: uid }), 'RM task added', () => { setTaskForm({ ...taskForm, title: '', internal_notes: '' }); void refresh(); }); }}>Add to Work Queue</Button></div>
        </Panel>
        <Panel title="My Work Queue (Sorted by Overdue & Priority)">
          <Q q={workItems}>
            {() => sorted.length ? (
              <Table head={['Code', 'Task', 'Category', 'Startup / Deal', 'Priority', 'Due', 'Status', 'Action']} exportName="rm-work-queue">
                {sorted.map((t) => {
                  const over = isTaskOverdue(t.due_date, t.status, today);
                  return (
                    <tr key={t.id}>
                      <td className="font-mono text-xs">{t.task_code}</td>
                      <td><div className="font-medium">{t.title}</div>{t.pending_reason && <div className="text-xs text-muted-foreground">Pending: {t.pending_reason}</div>}</td>
                      <td className="text-xs">{t.category.replaceAll('_', ' ')}</td>
                      <td className="text-xs">{t.startup_name || '—'}{t.deal_code ? ` (${t.deal_code})` : ''}</td>
                      <td><Pill tone={t.priority === 'critical' ? 'danger' : t.priority === 'high' ? 'warning' : 'muted'}>{t.priority}</Pill></td>
                      <td className="text-xs">{t.due_date ?? '—'}{over && <span className="ml-1 text-destructive font-semibold">Overdue</span>}</td>
                      <td><Pill tone={statusTone(t.status) as 'success' | 'warning' | 'danger' | 'muted'}>{t.status.replaceAll('_', ' ')}</Pill></td>
                      <td>
                        <select className={inputCls} value={t.status} onChange={(e) => {
                          const next = e.target.value;
                          const reason = next.startsWith('waiting_') ? (window.prompt('Pending reason (required):') ?? '') : t.pending_reason;
                          void run(db.from('rm_work_items').update({ status: next, pending_reason: reason, completed_at: next === 'completed' ? new Date().toISOString() : null, updated_at: new Date().toISOString() }).eq('id', t.id), 'Status updated', () => { window.__lovableEvents?.track?.('project.rm_task_updated', { category: t.category, priority: t.priority, status: next }); void refresh(); });
                        }}>
                          {RM_TASK_STATUSES.map((s) => <option key={s} value={s}>{s.replaceAll('_', ' ')}</option>)}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </Table>
            ) : <Empty>No RM tasks in queue yet.</Empty>}
          </Q>
        </Panel>
      </div>
    );
  }

  if (section === 'ir-matching') {
    const selected = fs.find((f) => f.id === matchFundingId) ?? fs[0];
    const matchInputs = (investors.data ?? []).map((inv) => ({
      id: inv.user_id,
      investor_code: inv.investor_code,
      full_name: inv.full_name,
      kyc_status: inv.status,
      preferred_industries: inv.industries,
      min_ticket: inv.min_ticket,
      max_ticket: inv.max_ticket,
    }));
    const matches = selected ? matchInvestorsForStartup(selected, matchInputs) : [];
    return (
      <div className="space-y-4">
        <Panel title="Investor Matching & Startup Circulation">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Select Startup">
              <select className={inputCls} value={selected?.id ?? ''} onChange={(e) => setMatchFundingId(e.target.value)}>
                {fs.map((f) => <option key={f.id} value={f.id}>{f.startup_name} ({f.industry ?? 'General'} · {money(f.funding_required)})</option>)}
              </select>
            </Field>
            {selected && (
              <div className="dash-card p-3 text-xs space-y-1">
                <div><strong>Status:</strong> {selected.status.replaceAll('_', ' ')} · <strong>Verification:</strong> {selected.verification_status.replaceAll('_', ' ')}</div>
                <div><strong>Administrator Approved:</strong> {selected.admin_approved ? 'Yes (Eligible for circulation)' : 'Pending Admin approval (RM cannot self-publish)'}</div>
              </div>
            )}
          </div>
        </Panel>
        <Panel title={`Matched Verified Investors (${matches.length})`}>
          <Q q={investors}>
            {() => matches.length ? (
              <Table head={['Investor ID', 'Name', 'Match Score', 'Reasons', 'Action']} exportName="rm-investor-matches">
                {matches.map((m) => (
                  <tr key={m.id}>
                    <td className="font-mono text-xs">{m.investor_code}</td>
                    <td>{m.full_name}</td>
                    <td><Pill tone={m.score >= 80 ? 'success' : 'warning'}>{m.score}%</Pill></td>
                    <td className="text-xs">{m.reasons.join(' · ')}</td>
                    <td>
                      <Button size="sm" variant="outline" disabled={!selected?.admin_approved && !canRmPerformAction('publish_without_admin', isAdmin)} onClick={() => {
                        if (!selected) return;
                        void run(db.from('rm_communications').insert({ channel: 'circulation', entity_type: 'startup', entity_id: selected.id, recipient_label: `${m.full_name} (${m.investor_code})`, subject: `Opportunity shared: ${selected.startup_name}`, body: `Circulated ${selected.startup_name} (${money(selected.funding_required)}) to ${m.investor_code}.`, status: 'sent', created_by: uid }), 'Opportunity circulated & logged', () => { window.__lovableEvents?.track?.('project.rm_investor_circulated', { match_score: m.score, has_admin_approval: !!selected.admin_approved }); void refresh(); });
                      }}>Share Opportunity</Button>
                    </td>
                  </tr>
                ))}
              </Table>
            ) : <Empty>No verified investors matched yet.</Empty>}
          </Q>
        </Panel>
      </div>
    );
  }

  if (section === 'ir-val-verify') return <ValuationVerificationDesk uid={uid} roles={isAdmin ? ['rm', 'admin'] : ['rm']} />;

  if (section === 'ir-jury') {
    return (
      <div className="space-y-4">
        <Panel title="Recommend Startup for Jury Valuation & Tagging">
          <p className="mb-3 text-xs text-muted-foreground">RM can recommend and forward startups to Jury and answer Jury queries. Only Jury/Administrator can approve Jury tags or final valuation.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Startup">
              <select className={inputCls} value={juryForm.funding_id} onChange={(e) => setJuryForm({ ...juryForm, funding_id: e.target.value })}>
                <option value="">Select startup…</option>
                {fs.map((f) => <option key={f.id} value={f.id}>{f.startup_name}</option>)}
              </select>
            </Field>
            <Field label="Evaluation Type">
              <select className={inputCls} value={juryForm.evaluation_type} onChange={(e) => setJuryForm({ ...juryForm, evaluation_type: e.target.value })}>
                <option value="valuation_only">Business Valuation Only</option>
                <option value="jury_tagging_only">Jury Tagging Only</option>
                <option value="valuation_and_tagging">Valuation + Jury Tagging</option>
                <option value="reassessment">Reassessment</option>
                <option value="renewal">Renewal</option>
              </select>
            </Field>
            <Field label="Priority"><select className={inputCls} value={juryForm.priority} onChange={(e) => setJuryForm({ ...juryForm, priority: e.target.value })}><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></Field>
            <Field label="Suggested Tag Categories (comma-separated)"><input className={inputCls} value={juryForm.requested_tags} onChange={(e) => setJuryForm({ ...juryForm, requested_tags: e.target.value })} /></Field>
            <Field label="Recommendation Reason"><input className={inputCls} value={juryForm.recommended_reason} onChange={(e) => setJuryForm({ ...juryForm, recommended_reason: e.target.value })} placeholder="Why this startup is ready for Jury" /></Field>
            <label className="flex items-center gap-2 text-xs pt-6"><input type="checkbox" checked={juryForm.startup_consent} onChange={(e) => setJuryForm({ ...juryForm, startup_consent: e.target.checked })} /> Startup consent recorded</label>
          </div>
          <div className="mt-3">
            <Button onClick={() => {
              const st = fs.find((f) => f.id === juryForm.funding_id);
              if (!st) { toast.error('Select a startup'); return; }
              if (!juryForm.startup_consent) { toast.error('Startup consent is required'); return; }
              const tags = juryForm.requested_tags.split(',').map((s) => s.trim()).filter(Boolean);
              void run(db.from('rm_jury_requests').insert({ funding_id: st.id, startup_name: st.startup_name, source: 'rm_recommended', evaluation_type: juryForm.evaluation_type, requested_tags: tags, recommended_reason: juryForm.recommended_reason.trim() || null, startup_consent: true, priority: juryForm.priority, status: 'forwarded_to_jury', rm_user_id: uid }), 'Forwarded to Jury', () => { setJuryForm({ ...juryForm, recommended_reason: '' }); void refresh(); });
            }}>Forward to Jury</Button>
          </div>
        </Panel>
        <Panel title="Valuation & Jury Pipeline">
          <Q q={juryReqs}>
            {(list) => list.length ? (
              <Table head={['Startup', 'Type', 'Requested Tags', 'Status', 'Valuation / Approved Tags', 'Queries / Action']} exportName="rm-jury-pipeline">
                {list.map((r) => (
                  <tr key={r.id}>
                    <td className="font-medium">{r.startup_name}</td>
                    <td className="text-xs">{r.evaluation_type.replaceAll('_', ' ')}</td>
                    <td className="text-xs">{r.requested_tags.join(', ') || '—'}</td>
                    <td><Pill tone={statusTone(r.status) as 'success' | 'warning' | 'danger' | 'muted'}>{r.status.replaceAll('_', ' ')}</Pill></td>
                    <td className="text-xs">{r.estimated_valuation ? `${money(r.estimated_valuation)} (${r.valuation_method ?? 'Method'})` : 'Pending'}{r.approved_tags.length > 0 && <div>Tags: {r.approved_tags.join(', ')}</div>}</td>
                    <td>
                      <div className="flex flex-wrap gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => {
                          const ans = window.prompt('Enter RM response to Jury query:', r.rm_response ?? '');
                          if (ans === null) return;
                          void run(db.from('rm_jury_requests').update({ rm_response: ans, updated_at: new Date().toISOString() }).eq('id', r.id), 'RM response saved', () => void refresh());
                        }}>Respond to Query</Button>
                        {r.status === 'jury_approved' && (
                          <Button size="sm" onClick={() => void run(db.from('rm_jury_requests').update({ circulation_status: 'pending_admin', updated_at: new Date().toISOString() }).eq('id', r.id), 'Submitted for Admin circulation approval', () => void refresh())}>Request Circulation</Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </Table>
            ) : <Empty>No Jury valuation or tagging requests yet.</Empty>}
          </Q>
        </Panel>
      </div>
    );
  }

  if (section === 'ir-dd') {
    const handleAnalyzeDd = async () => {
      const startupName = ddForm.startup_name.trim();
      if (startupName.length < 2) {
        toast.error('Enter startup name first');
        return;
      }
      if (ddAiNotes.trim().length < 20) {
        toast.error('Enter at least 20 characters of due diligence notes');
        return;
      }
      setDdAiBusy(true);
      try {
        const res = await runDdAnalysis({
          data: { startupName, category: ddForm.category, notes: ddAiNotes.trim() },
        });
        if ('error' in res) {
          toast.error(res.error);
          return;
        }
        setDdAiResult(res.result);
        toast.success('Structured risk summary generated');
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Could not analyze due diligence notes');
      } finally {
        setDdAiBusy(false);
      }
    };

    return (
      <div className="space-y-4">
        <Panel title="AI Due Diligence Risk Summary & Suggested Next Steps">
          <p className="mb-3 text-xs text-muted-foreground">
            Paste raw due diligence notes for the startup selected below. AI generates a structured risk level, key risk flags, and recommended next steps for RM review.
          </p>
          <Field label="Due Diligence Notes">
            <textarea
              className={areaCls}
              rows={4}
              value={ddAiNotes}
              onChange={(e) => setDdAiNotes(e.target.value)}
              placeholder="Paste financial, legal, compliance, or founder verification notes (min 20 characters)..."
            />
          </Field>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button disabled={ddAiBusy} onClick={() => void handleAnalyzeDd()}>
              {ddAiBusy ? 'Analyzing notes…' : 'Generate Risk Summary'}
            </Button>
            {ddAiResult && (
              <Button
                variant="outline"
                onClick={() => {
                  setDdForm((prev) => ({
                    ...prev,
                    risk_flags: formatDdRiskFlags(ddAiResult),
                    summary: formatDdSummaryWithSteps(ddAiResult),
                  }));
                  toast.success('Copied AI risk flags and summary into the DD Case form');
                }}
              >
                Use in DD Case Form
              </Button>
            )}
          </div>
          {ddAiResult && (
            <div className="mt-4 space-y-3 rounded-lg border border-border bg-muted/30 p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground">Overall Risk:</span>
                <Pill tone={ddAiResult.overallRisk === 'low' ? 'success' : ddAiResult.overallRisk === 'medium' ? 'warning' : 'danger'}>
                  {ddAiResult.overallRisk.toUpperCase()}
                </Pill>
              </div>
              <p>{ddAiResult.executiveSummary}</p>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Key Risk Flags</p>
                <ul className="mt-1 space-y-1 text-xs">
                  {ddAiResult.riskFlags.map((flag, i) => (
                    <li key={`${flag.area}-${i}`} className="flex flex-wrap items-start gap-2">
                      <Pill tone={flag.severity === 'low' ? 'success' : flag.severity === 'medium' ? 'warning' : 'danger'}>
                        {flag.severity}
                      </Pill>
                      <span><strong>{flag.area}:</strong> {flag.detail}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Suggested Next Steps</p>
                <ol className="mt-1 list-decimal space-y-1 pl-5 text-xs">
                  {ddAiResult.nextSteps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>
            </div>
          )}
        </Panel>
        <Panel title="Create Due Diligence & Legal Documentation Case">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Startup Name"><input className={inputCls} value={ddForm.startup_name} onChange={(e) => setDdForm({ ...ddForm, startup_name: e.target.value })} placeholder="Startup name" /></Field>
            <Field label="Deal ID (optional)"><select className={inputCls} value={ddForm.deal_code} onChange={(e) => setDdForm({ ...ddForm, deal_code: e.target.value })}><option value="">None / General</option>{bs.map((b) => <option key={b.id} value={b.deal_code}>{b.deal_code}</option>)}</select></Field>
            <Field label="DD Category"><select className={inputCls} value={ddForm.category} onChange={(e) => setDdForm({ ...ddForm, category: e.target.value })}>{RM_DD_CATEGORIES.map((c) => <option key={c} value={c}>{c.toUpperCase()}</option>)}</select></Field>
            <Field label="Authorized Reviewer"><input className={inputCls} value={ddForm.reviewer_name} onChange={(e) => setDdForm({ ...ddForm, reviewer_name: e.target.value })} placeholder="Legal / Finance / External reviewer" /></Field>
            <Field label="Risk Flags"><input className={inputCls} value={ddForm.risk_flags} onChange={(e) => setDdForm({ ...ddForm, risk_flags: e.target.value })} placeholder="Any red flags or pending clauses" /></Field>
            <Field label="Summary / NDA & Agreement Notes"><input className={inputCls} value={ddForm.summary} onChange={(e) => setDdForm({ ...ddForm, summary: e.target.value })} /></Field>
          </div>
          <div className="mt-3"><Button onClick={() => { if (!ddForm.startup_name.trim()) { toast.error('Enter startup name'); return; } const ddCategory = ddForm.category; void run(db.from('rm_due_diligence').insert({ ...ddForm, startup_name: ddForm.startup_name.trim(), rm_user_id: uid }), 'Due diligence case created', () => { window.__lovableEvents?.track?.('project.rm_due_diligence_updated', { action: 'created', category: ddCategory, status: 'open' }); setDdForm({ ...ddForm, startup_name: '', risk_flags: '', summary: '' }); void refresh(); }); }}>Create DD Case</Button></div>
        </Panel>
        <Panel title="Active Due Diligence & Legal Coordination Cases">
          <Q q={ddCases}>
            {(list) => list.length ? (
              <Table head={['Startup', 'Deal', 'Category', 'Reviewer', 'Risk Flags', 'Status', 'Update']} exportName="rm-due-diligence">
                {list.map((c) => (
                  <tr key={c.id}>
                    <td className="font-medium">{c.startup_name}</td>
                    <td className="font-mono text-xs">{c.deal_code || '—'}</td>
                    <td className="text-xs uppercase">{c.category}</td>
                    <td className="text-xs">{c.reviewer_name || 'Unassigned'}</td>
                    <td className="text-xs">{c.risk_flags || 'None'}</td>
                    <td><Pill tone={statusTone(c.status) as 'success' | 'warning' | 'danger' | 'muted'}>{c.status.replaceAll('_', ' ')}</Pill></td>
                    <td>
                      <select className={inputCls} value={c.status} onChange={(e) => { const next = e.target.value; void run(db.from('rm_due_diligence').update({ status: next, updated_at: new Date().toISOString() }).eq('id', c.id), 'DD status updated', () => { window.__lovableEvents?.track?.('project.rm_due_diligence_updated', { action: 'status_updated', category: c.category, status: next }); void refresh(); }); }}>
                        {['open', 'documents_requested', 'in_review', 'risk_flagged', 'completed', 'escalated'].map((s) => <option key={s} value={s}>{s.replaceAll('_', ' ')}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </Table>
            ) : <Empty>No due diligence cases yet.</Empty>}
          </Q>
        </Panel>
      </div>
    );
  }

  if (section === 'ir-post') {
    return (
      <div className="space-y-4">
        <Panel title="Add Post-Investment Relationship Tracker">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Deal ID"><input className={inputCls} value={postForm.deal_code} onChange={(e) => setPostForm({ ...postForm, deal_code: e.target.value })} placeholder="DEAL-000001" /></Field>
            <Field label="Startup Name"><input className={inputCls} value={postForm.startup_name} onChange={(e) => setPostForm({ ...postForm, startup_name: e.target.value })} /></Field>
            <Field label="Investor ID"><input className={inputCls} value={postForm.investor_code} onChange={(e) => setPostForm({ ...postForm, investor_code: e.target.value })} placeholder="INV-10021" /></Field>
            <Field label="Relationship Health"><select className={inputCls} value={postForm.relationship_health} onChange={(e) => setPostForm({ ...postForm, relationship_health: e.target.value })}><option value="healthy">Healthy</option><option value="watch">Watch</option><option value="at_risk">At Risk</option></select></Field>
            <Field label="Next Quarterly Report Due"><input type="date" className={inputCls} value={postForm.next_report_due} onChange={(e) => setPostForm({ ...postForm, next_report_due: e.target.value })} /></Field>
            <Field label="Next Follow-up Date"><input type="date" className={inputCls} value={postForm.follow_up_date} onChange={(e) => setPostForm({ ...postForm, follow_up_date: e.target.value })} /></Field>
          </div>
          <div className="mt-3"><Button onClick={() => { if (!postForm.deal_code.trim() || !postForm.startup_name.trim()) { toast.error('Enter deal ID and startup name'); return; } void run(db.from('rm_post_investment').insert({ ...postForm, deal_code: postForm.deal_code.trim(), startup_name: postForm.startup_name.trim(), rm_user_id: uid }), 'Post-investment record added', () => { setPostForm({ ...postForm, deal_code: '', startup_name: '', investor_code: '' }); void refresh(); }); }}>Add Portfolio Relationship</Button></div>
        </Panel>
        <Panel title="Post-Investment Portfolio & Reporting">
          <Q q={postInvs}>
            {(list) => list.length ? (
              <Table head={['Deal', 'Startup', 'Investor', 'Health', 'Tranche', 'Next Report Due', 'Report Status']} exportName="rm-post-investment">
                {list.map((p) => (
                  <tr key={p.id}>
                    <td className="font-mono text-xs">{p.deal_code}</td>
                    <td className="font-medium">{p.startup_name}</td>
                    <td className="font-mono text-xs">{p.investor_code || '—'}</td>
                    <td><Pill tone={p.relationship_health === 'healthy' ? 'success' : p.relationship_health === 'watch' ? 'warning' : 'danger'}>{p.relationship_health.replaceAll('_', ' ')}</Pill></td>
                    <td className="text-xs">{p.tranche_status}</td>
                    <td className="text-xs">{p.next_report_due ?? '—'}</td>
                    <td>
                      <select className={inputCls} value={p.last_report_status} onChange={(e) => void run(db.from('rm_post_investment').update({ last_report_status: e.target.value, updated_at: new Date().toISOString() }).eq('id', p.id), 'Report status updated', () => void refresh())}>
                        <option value="pending">Pending</option><option value="submitted">Submitted</option><option value="reviewed">Reviewed by Investor</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </Table>
            ) : <Empty>No post-investment relationships tracked yet.</Empty>}
          </Q>
        </Panel>
      </div>
    );
  }

  if (section === 'ir-comms') {
    return (
      <div className="space-y-4">
        <Panel title="RM Communication Center (Deal-Linked & Template-Approved)">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Channel"><select className={inputCls} value={commForm.channel} onChange={(e) => setCommForm({ ...commForm, channel: e.target.value })}><option value="in_app">In-App Message</option><option value="email">Approved Email</option><option value="whatsapp">Authorized WhatsApp</option><option value="meeting">Meeting Scheduled</option></select></Field>
            <Field label="Approved Template">
              <select className={inputCls} value={commForm.template_key} onChange={(e) => {
                const key = e.target.value;
                const tpl = RM_COMM_TEMPLATES[key];
                setCommForm({ ...commForm, template_key: key, subject: tpl?.subject ?? commForm.subject, body: tpl?.body ?? commForm.body });
              }}>
                {Object.entries(RM_COMM_TEMPLATES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </Field>
            <Field label="Deal ID (optional)"><input className={inputCls} value={commForm.deal_code} onChange={(e) => setCommForm({ ...commForm, deal_code: e.target.value })} placeholder="DEAL-000001" /></Field>
            <Field label="Recipient"><input className={inputCls} value={commForm.recipient_label} onChange={(e) => setCommForm({ ...commForm, recipient_label: e.target.value })} placeholder="Startup or Investor ID" /></Field>
            <Field label="Subject"><input className={inputCls} value={commForm.subject} onChange={(e) => setCommForm({ ...commForm, subject: e.target.value })} /></Field>
            <Field label="Schedule (optional)"><input type="datetime-local" className={inputCls} value={commForm.scheduled_at} onChange={(e) => setCommForm({ ...commForm, scheduled_at: e.target.value })} /></Field>
          </div>
          <div className="mt-3"><Field label="Message Body"><textarea className={areaCls} rows={3} value={commForm.body} onChange={(e) => setCommForm({ ...commForm, body: e.target.value })} /></Field></div>
          <div className="mt-3"><Button onClick={() => { if (!commForm.recipient_label.trim() || !commForm.subject.trim()) { toast.error('Enter recipient and subject'); return; } void run(db.from('rm_communications').insert({ channel: commForm.channel, template_key: commForm.template_key, deal_code: commForm.deal_code.trim() || null, recipient_label: commForm.recipient_label.trim(), subject: commForm.subject.trim(), body: commForm.body.trim(), scheduled_at: commForm.scheduled_at ? new Date(commForm.scheduled_at).toISOString() : null, status: 'logged', created_by: uid }), 'Communication logged', () => { setCommForm({ ...commForm, recipient_label: '' }); void refresh(); }); }}>Log Communication</Button></div>
        </Panel>
        <Panel title="Communication & Circulation History">
          <Q q={comms}>
            {(list) => list.length ? (
              <Table head={['Date', 'Channel', 'Deal', 'Recipient', 'Subject', 'Status']} exportName="rm-communications">
                {list.map((c) => (
                  <tr key={c.id}>
                    <td className="text-xs">{investmentDate(c.created_at)}</td>
                    <td className="text-xs uppercase">{c.channel}</td>
                    <td className="font-mono text-xs">{c.deal_code || '—'}</td>
                    <td className="text-xs">{c.recipient_label}</td>
                    <td className="font-medium text-xs">{c.subject}</td>
                    <td><Pill tone="muted">{c.status}</Pill></td>
                  </tr>
                ))}
              </Table>
            ) : <Empty>No RM communications logged yet.</Empty>}
          </Q>
        </Panel>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Panel title="Raise RM Escalation (Administrator / Legal / Finance)">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Category"><select className={inputCls} value={escForm.category} onChange={(e) => setEscForm({ ...escForm, category: e.target.value })}>{RM_ESCALATION_CATEGORIES.map((c) => <option key={c} value={c}>{c.replaceAll('_', ' ')}</option>)}</select></Field>
          <Field label="Target Team"><select className={inputCls} value={escForm.target_team} onChange={(e) => setEscForm({ ...escForm, target_team: e.target.value })}><option value="admin">Administrator</option><option value="legal">Legal</option><option value="finance">Finance</option></select></Field>
          <Field label="Priority"><select className={inputCls} value={escForm.priority} onChange={(e) => setEscForm({ ...escForm, priority: e.target.value })}><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option></select></Field>
          <Field label="Deal ID (optional)"><input className={inputCls} value={escForm.deal_code} onChange={(e) => setEscForm({ ...escForm, deal_code: e.target.value })} placeholder="DEAL-000001" /></Field>
          <Field label="Escalation Title"><input className={inputCls} value={escForm.title} onChange={(e) => setEscForm({ ...escForm, title: e.target.value })} placeholder="Brief summary of issue" /></Field>
          <Field label="Evidence / Notes"><input className={inputCls} value={escForm.evidence_notes} onChange={(e) => setEscForm({ ...escForm, evidence_notes: e.target.value })} /></Field>
        </div>
        <div className="mt-3"><Button onClick={() => { if (!escForm.title.trim()) { toast.error('Enter escalation title'); return; } const { category, target_team, priority } = escForm; void run(db.from('rm_escalations').insert({ ...escForm, title: escForm.title.trim(), deal_code: escForm.deal_code.trim() || null, created_by: uid }), 'Escalation raised', () => { window.__lovableEvents?.track?.('project.rm_escalation_raised', { category, target_team, priority }); setEscForm({ ...escForm, title: '', evidence_notes: '' }); void refresh(); }); }}>Submit Escalation</Button></div>
      </Panel>
      <Panel title="RM Escalation History">
        <Q q={escalations}>
          {(list) => list.length ? (
            <Table head={['Date', 'Category', 'Team', 'Deal', 'Title', 'Priority', 'Status']} exportName="rm-escalations">
              {list.map((e) => (
                <tr key={e.id}>
                  <td className="text-xs">{investmentDate(e.created_at)}</td>
                  <td className="text-xs">{e.category.replaceAll('_', ' ')}</td>
                  <td className="text-xs uppercase">{e.target_team}</td>
                  <td className="font-mono text-xs">{e.deal_code || '—'}</td>
                  <td className="font-medium text-xs">{e.title}</td>
                  <td><Pill tone={e.priority === 'critical' ? 'danger' : 'warning'}>{e.priority}</Pill></td>
                  <td><Pill tone={statusTone(e.status) as 'success' | 'warning' | 'danger' | 'muted'}>{e.status.replaceAll('_', ' ')}</Pill></td>
                </tr>
              ))}
            </Table>
          ) : <Empty>No escalations raised.</Empty>}
        </Q>
      </Panel>
    </div>
  );
}