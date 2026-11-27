import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Empty, ErrorNote, Field, Loading, Panel, Pill, Table, areaCls, inputCls } from '@/components/work/common';
import {
  JURY_DECISIONS,
  SUPPORT_ESCALATION_LEVELS,
  SUPPORT_MODULES,
  VALUATION_METHODS,
  canRequestCirculation,
  slaHoursForLevel,
  type SupportLevel,
} from '@/lib/investment/jury-tagging-rules';
import { investmentDate, investmentDb as db, investmentMoney as money, investmentRows as rows, statusTone } from './data';

type TagCat = { id: string; name: string; description: string | null; eligibility_criteria: string | null; required_evidence: string | null; active: boolean };
type JuryReq = {
  id: string; funding_id: string | null; startup_name: string; source: string; evaluation_type: string;
  requested_tags: string[]; approved_tags: string[]; status: string; priority: string;
  valuation_method: string | null; estimated_valuation: number | null; valuation_range: string | null;
  valuation_assumptions: string | null; valuation_limitations: string | null; confidence_level: string | null;
  jury_decision: string | null; jury_feedback: string | null; jury_queries: string | null; rm_response: string | null;
  conflict_declared: boolean; conflict_notes: string | null;
  circulation_status: string; fee_amount: number; fee_status: string; fee_reference: string | null; created_at: string;
};
type SupportEsc = {
  id: string; ticket_ref: string; module: string; category: string; level: string;
  target_department: string; sla_hours: number; summary: string; coordination_notes: string | null; status: string; created_at: string;
};

function useQ<T>(key: unknown[], fn: () => Promise<T>) {
  return useQuery({ queryKey: ['jury-tagging', ...key], queryFn: fn });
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

export function StartupValuationTagging({ uid }: { uid: string }) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ['jury-tagging'] });
  const tags = useQ<TagCat[]>(['tags'], () => rows(db.from('jury_tag_categories').select('*').eq('active', true).order('name')));
  const funding = useQ<{ id: string; startup_name: string }[]>(['my-funding', uid], () => rows(db.from('inv_funding').select('id,startup_name').eq('owner_user_id', uid)));
  const reqs = useQ<JuryReq[]>(['startup-reqs', uid], () => rows(db.from('rm_jury_requests').select('*').order('created_at', { ascending: false })));
  const [form, setForm] = useState({ funding_id: '', startup_name: '', evaluation_type: 'valuation_and_tagging', requested_tags: [] as string[], recommended_reason: '' });

  const toggleTag = (name: string) => setForm((f) => ({
    ...f,
    requested_tags: f.requested_tags.includes(name) ? f.requested_tags.filter((t) => t !== name) : [...f.requested_tags, name],
  }));

  return (
    <div className="space-y-4">
      <Panel title="Apply for Business Valuation & Jury Tagging">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Funding Profile (optional)">
            <select className={inputCls} value={form.funding_id} onChange={(e) => {
              const f = (funding.data ?? []).find((x) => x.id === e.target.value);
              setForm({ ...form, funding_id: e.target.value, startup_name: f?.startup_name ?? form.startup_name });
            }}>
              <option value="">Select funding profile…</option>
              {(funding.data ?? []).map((f) => <option key={f.id} value={f.id}>{f.startup_name}</option>)}
            </select>
          </Field>
          <Field label="Startup Name"><input className={inputCls} value={form.startup_name} onChange={(e) => setForm({ ...form, startup_name: e.target.value })} placeholder="Your startup name" /></Field>
          <Field label="Application Type">
            <select className={inputCls} value={form.evaluation_type} onChange={(e) => setForm({ ...form, evaluation_type: e.target.value })}>
              <option value="valuation_only">Business Valuation Only</option>
              <option value="jury_tagging_only">Jury Tagging Only</option>
              <option value="valuation_and_tagging">Combined Valuation + Jury Tagging</option>
              <option value="renewal">Renewal / Reassessment</option>
            </select>
          </Field>
          <Field label="Supporting Notes / Financials Context"><input className={inputCls} value={form.recommended_reason} onChange={(e) => setForm({ ...form, recommended_reason: e.target.value })} placeholder="Revenue, traction, or reassessment reason" /></Field>
        </div>
        <div className="mt-3">
          <p className="text-xs font-medium text-muted-foreground mb-1.5">Select Jury Tag Categories</p>
          <div className="flex flex-wrap gap-2">
            {(tags.data ?? []).map((t) => (
              <button key={t.id} type="button" onClick={() => toggleTag(t.name)} className={`rounded-full border px-3 py-1 text-xs transition ${form.requested_tags.includes(t.name) ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-surface'}`}>
                {t.name}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-3">
          <Button onClick={() => {
            if (!form.startup_name.trim()) { toast.error('Enter startup name'); return; }
            void run(db.from('rm_jury_requests').insert({
              funding_id: form.funding_id || null, startup_name: form.startup_name.trim(), source: 'startup_self',
              evaluation_type: form.evaluation_type, requested_tags: form.requested_tags,
              recommended_reason: form.recommended_reason.trim() || null, startup_consent: true,
              applicant_user_id: uid, status: 'submitted',
            }), 'Valuation & Jury application submitted', () => { setForm({ ...form, requested_tags: [], recommended_reason: '' }); void refresh(); });
          }}>Submit Application</Button>
        </div>
      </Panel>
      <Panel title="My Valuation & Jury Tagging Applications">
        <Q q={reqs}>
          {(list) => list.length ? (
            <Table head={['Date', 'Startup', 'Type', 'Status', 'Valuation Summary', 'Awarded Tags', 'Jury Queries & Feedback']}>
              {list.map((r) => (
                <tr key={r.id}>
                  <td className="text-xs">{investmentDate(r.created_at)}</td>
                  <td className="font-medium">{r.startup_name}</td>
                  <td className="text-xs">{r.evaluation_type.replaceAll('_', ' ')}</td>
                  <td><Pill tone={statusTone(r.jury_decision ?? r.status) as 'success' | 'warning' | 'danger' | 'muted'}>{(r.jury_decision ?? r.status).replaceAll('_', ' ')}</Pill></td>
                  <td className="text-xs">{r.estimated_valuation ? `${money(r.estimated_valuation)} (${r.valuation_method ?? 'Method'})${r.valuation_range ? ` · Range: ${r.valuation_range}` : ''}` : 'Under evaluation'}</td>
                  <td className="text-xs">{r.approved_tags.length ? r.approved_tags.join(', ') : 'Pending'}</td>
                  <td className="text-xs">
                    {r.jury_queries && <div className="text-warning">Query: {r.jury_queries}</div>}
                    {r.jury_feedback && <div>Feedback: {r.jury_feedback}</div>}
                    {r.jury_queries && <Button size="sm" variant="outline" className="mt-1" onClick={() => {
                      const ans = window.prompt('Respond to Jury query:', r.rm_response ?? '');
                      if (ans === null) return;
                      void run(db.from('rm_jury_requests').update({ rm_response: ans, updated_at: new Date().toISOString() }).eq('id', r.id), 'Response submitted', () => void refresh());
                    }}>Reply to Query</Button>}
                  </td>
                </tr>
              ))}
            </Table>
          ) : <Empty>No valuation or jury tagging applications yet.</Empty>}
        </Q>
      </Panel>
    </div>
  );
}

export function JuryValuationWorkspace({ uid }: { uid: string }) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ['jury-tagging'] });
  const reqs = useQ<JuryReq[]>(['jury-ws'], () => rows(db.from('rm_jury_requests').select('*').order('created_at', { ascending: false })));
  const tags = useQ<TagCat[]>(['tags'], () => rows(db.from('jury_tag_categories').select('*').eq('active', true).order('name')));
  const [activeId, setActiveId] = useState('');
  const [evalForm, setEvalForm] = useState({
    valuation_method: VALUATION_METHODS[0] as string, estimated_valuation: '', valuation_range: '',
    valuation_assumptions: '', valuation_limitations: '', confidence_level: 'medium',
    jury_decision: 'approved', approved_tags: [] as string[], jury_feedback: '', jury_queries: '',
    conflict_declared: false, conflict_notes: '',
  });
  const selected = (reqs.data ?? []).find((r) => r.id === activeId);

  return (
    <div className="space-y-4">
      <Panel title="Independent Jury Valuation & Tagging Queue">
        <Q q={reqs}>
          {(list) => list.length ? (
            <Table head={['Startup', 'Source', 'Type', 'Requested Tags', 'Decision', 'Circulation', 'Action']}>
              {list.map((r) => (
                <tr key={r.id}>
                  <td className="font-medium">{r.startup_name}</td>
                  <td className="text-xs">{r.source.replaceAll('_', ' ')}</td>
                  <td className="text-xs">{r.evaluation_type.replaceAll('_', ' ')}</td>
                  <td className="text-xs">{r.requested_tags.join(', ') || '—'}</td>
                  <td><Pill tone={statusTone(r.jury_decision ?? r.status) as 'success' | 'warning' | 'danger' | 'muted'}>{(r.jury_decision ?? r.status).replaceAll('_', ' ')}</Pill></td>
                  <td className="text-xs">{r.circulation_status.replaceAll('_', ' ')}</td>
                  <td>
                    <Button size="sm" variant="outline" onClick={() => {
                      setActiveId(r.id);
                      setEvalForm({
                        valuation_method: r.valuation_method ?? VALUATION_METHODS[0],
                        estimated_valuation: r.estimated_valuation ? String(r.estimated_valuation) : '',
                        valuation_range: r.valuation_range ?? '',
                        valuation_assumptions: r.valuation_assumptions ?? '',
                        valuation_limitations: r.valuation_limitations ?? '',
                        confidence_level: r.confidence_level ?? 'medium',
                        jury_decision: r.jury_decision ?? 'approved',
                        approved_tags: r.approved_tags.length ? r.approved_tags : r.requested_tags,
                        jury_feedback: r.jury_feedback ?? '',
                        jury_queries: r.jury_queries ?? '',
                        conflict_declared: r.conflict_declared,
                        conflict_notes: r.conflict_notes ?? '',
                      });
                    }}>Evaluate</Button>
                  </td>
                </tr>
              ))}
            </Table>
          ) : <Empty>No startups queued for Jury valuation or tagging.</Empty>}
        </Q>
      </Panel>
      {selected && (
        <Panel title={`Jury Evaluation: ${selected.startup_name}`}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Valuation Method">
              <select className={inputCls} value={evalForm.valuation_method} onChange={(e) => setEvalForm({ ...evalForm, valuation_method: e.target.value })}>
                {VALUATION_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </Field>
            <Field label="Estimated Valuation (₹)"><input type="number" className={inputCls} value={evalForm.estimated_valuation} onChange={(e) => setEvalForm({ ...evalForm, estimated_valuation: e.target.value })} placeholder="e.g. 25000000" /></Field>
            <Field label="Valuation Range"><input className={inputCls} value={evalForm.valuation_range} onChange={(e) => setEvalForm({ ...evalForm, valuation_range: e.target.value })} placeholder="₹2.2 Cr – ₹2.8 Cr" /></Field>
            <Field label="Confidence Level">
              <select className={inputCls} value={evalForm.confidence_level} onChange={(e) => setEvalForm({ ...evalForm, confidence_level: e.target.value })}>
                <option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
              </select>
            </Field>
            <Field label="Jury Decision">
              <select className={inputCls} value={evalForm.jury_decision} onChange={(e) => setEvalForm({ ...evalForm, jury_decision: e.target.value })}>
                {JURY_DECISIONS.map((d) => <option key={d} value={d}>{d.replaceAll('_', ' ')}</option>)}
              </select>
            </Field>
            <label className="flex items-center gap-2 text-xs pt-6"><input type="checkbox" checked={evalForm.conflict_declared} onChange={(e) => setEvalForm({ ...evalForm, conflict_declared: e.target.checked })} /> Declare Conflict of Interest</label>
            <Field label="Key Assumptions"><textarea className={areaCls} rows={2} value={evalForm.valuation_assumptions} onChange={(e) => setEvalForm({ ...evalForm, valuation_assumptions: e.target.value })} /></Field>
            <Field label="Limitations"><textarea className={areaCls} rows={2} value={evalForm.valuation_limitations} onChange={(e) => setEvalForm({ ...evalForm, valuation_limitations: e.target.value })} /></Field>
            <Field label="Query to Startup / RM"><textarea className={areaCls} rows={2} value={evalForm.jury_queries} onChange={(e) => setEvalForm({ ...evalForm, jury_queries: e.target.value })} /></Field>
          </div>
          <div className="mt-3">
            <p className="text-xs font-medium text-muted-foreground mb-1.5">Approve Jury Tags</p>
            <div className="flex flex-wrap gap-2">
              {(tags.data ?? []).map((t) => (
                <button key={t.id} type="button" onClick={() => setEvalForm((f) => ({ ...f, approved_tags: f.approved_tags.includes(t.name) ? f.approved_tags.filter((x) => x !== t.name) : [...f.approved_tags, t.name] }))} className={`rounded-full border px-3 py-1 text-xs ${evalForm.approved_tags.includes(t.name) ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-surface'}`}>
                  {t.name}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-3"><Field label="Jury Feedback / Report Summary"><textarea className={areaCls} rows={2} value={evalForm.jury_feedback} onChange={(e) => setEvalForm({ ...evalForm, jury_feedback: e.target.value })} /></Field></div>
          <div className="mt-3 flex gap-2">
            <Button onClick={() => {
              const val = evalForm.estimated_valuation ? Number(evalForm.estimated_valuation) : null;
              if (val !== null && (Number.isNaN(val) || val < 0)) { toast.error('Enter a valid non-negative valuation'); return; }
              void run(db.from('rm_jury_requests').update({
                assigned_jury_id: uid, valuation_method: evalForm.valuation_method, estimated_valuation: val,
                valuation_range: evalForm.valuation_range.trim() || null, valuation_assumptions: evalForm.valuation_assumptions.trim() || null,
                valuation_limitations: evalForm.valuation_limitations.trim() || null, confidence_level: evalForm.confidence_level,
                jury_decision: evalForm.jury_decision, approved_tags: evalForm.jury_decision === 'approved' ? evalForm.approved_tags : [],
                jury_feedback: evalForm.jury_feedback.trim() || null, jury_queries: evalForm.jury_queries.trim() || null,
                conflict_declared: evalForm.conflict_declared, conflict_notes: evalForm.conflict_notes.trim() || null,
                status: evalForm.jury_decision === 'approved' ? 'jury_approved' : evalForm.jury_decision,
                updated_at: new Date().toISOString(),
              }).eq('id', selected.id), 'Jury evaluation saved', () => { setActiveId(''); void refresh(); });
            }}>Save Jury Decision</Button>
            <Button variant="outline" onClick={() => setActiveId('')}>Cancel</Button>
          </div>
        </Panel>
      )}
    </div>
  );
}

export function AdminJuryTaggingDesk({ uid }: { uid: string }) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ['jury-tagging'] });
  const tags = useQ<TagCat[]>(['admin-tags'], () => rows(db.from('jury_tag_categories').select('*').order('name')));
  const reqs = useQ<JuryReq[]>(['admin-reqs'], () => rows(db.from('rm_jury_requests').select('*').order('created_at', { ascending: false })));
  const [tagForm, setTagForm] = useState({ name: '', description: '', eligibility_criteria: '', required_evidence: '' });

  return (
    <div className="space-y-4">
      <Panel title="Jury Tag Categories Configuration">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Tag Name"><input className={inputCls} value={tagForm.name} onChange={(e) => setTagForm({ ...tagForm, name: e.target.value })} placeholder="e.g. Export Ready" /></Field>
          <Field label="Description"><input className={inputCls} value={tagForm.description} onChange={(e) => setTagForm({ ...tagForm, description: e.target.value })} /></Field>
          <Field label="Eligibility Criteria"><input className={inputCls} value={tagForm.eligibility_criteria} onChange={(e) => setTagForm({ ...tagForm, eligibility_criteria: e.target.value })} /></Field>
          <Field label="Required Evidence"><input className={inputCls} value={tagForm.required_evidence} onChange={(e) => setTagForm({ ...tagForm, required_evidence: e.target.value })} /></Field>
        </div>
        <div className="mt-3"><Button onClick={() => { if (!tagForm.name.trim()) { toast.error('Enter tag name'); return; } void run(db.from('jury_tag_categories').insert({ ...tagForm, name: tagForm.name.trim(), created_by: uid }), 'Tag category added', () => { setTagForm({ name: '', description: '', eligibility_criteria: '', required_evidence: '' }); void refresh(); }); }}>Add Tag Category</Button></div>
        <div className="mt-4">
          <Q q={tags}>
            {(list) => <Table head={['Tag', 'Eligibility', 'Evidence', 'Active', 'Action']}>{list.map((t) => (
              <tr key={t.id}>
                <td className="font-medium">{t.name}</td><td className="text-xs">{t.eligibility_criteria || '—'}</td><td className="text-xs">{t.required_evidence || '—'}</td>
                <td><Pill tone={t.active ? 'success' : 'muted'}>{t.active ? 'Active' : 'Inactive'}</Pill></td>
                <td><Button size="sm" variant="outline" onClick={() => void run(db.from('jury_tag_categories').update({ active: !t.active }).eq('id', t.id), 'Updated', () => void refresh())}>{t.active ? 'Disable' : 'Enable'}</Button></td>
              </tr>
            ))}</Table>}
          </Q>
        </div>
      </Panel>
      <Panel title="Investor Circulation Approval Desk">
        <Q q={reqs}>
          {(list) => list.length ? (
            <Table head={['Startup', 'Jury Decision', 'Valuation', 'Approved Tags', 'Circulation', 'Admin Action']}>
              {list.map((r) => (
                <tr key={r.id}>
                  <td className="font-medium">{r.startup_name}</td>
                  <td><Pill tone={statusTone(r.jury_decision ?? r.status) as 'success' | 'warning' | 'danger' | 'muted'}>{(r.jury_decision ?? r.status).replaceAll('_', ' ')}</Pill></td>
                  <td className="text-xs">{r.estimated_valuation ? money(r.estimated_valuation) : '—'}</td>
                  <td className="text-xs">{r.approved_tags.join(', ') || '—'}</td>
                  <td><Pill tone={statusTone(r.circulation_status) as 'success' | 'warning' | 'danger' | 'muted'}>{r.circulation_status.replaceAll('_', ' ')}</Pill></td>
                  <td className="flex gap-1.5">
                    <Button size="sm" disabled={!canRequestCirculation(r)} onClick={() => void run(db.from('rm_jury_requests').update({ circulation_status: 'approved', circulation_approved_by: uid, circulation_approved_at: new Date().toISOString() }).eq('id', r.id), 'Approved for Investor circulation', () => void refresh())}>Approve Circulation</Button>
                    <Button size="sm" variant="outline" onClick={() => void run(db.from('rm_jury_requests').update({ circulation_status: 'rejected' }).eq('id', r.id), 'Circulation rejected', () => void refresh())}>Reject</Button>
                  </td>
                </tr>
              ))}
            </Table>
          ) : <Empty>No Jury applications pending circulation approval.</Empty>}
        </Q>
      </Panel>
    </div>
  );
}

export function FinanceJuryFeesDesk() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ['jury-tagging'] });
  const reqs = useQ<JuryReq[]>(['fin-reqs'], () => rows(db.from('rm_jury_requests').select('*').order('created_at', { ascending: false })));
  return (
    <Panel title="Valuation & Jury Tagging Fees Reconciliation">
      <Q q={reqs}>
        {(list) => list.length ? (
          <Table head={['Startup', 'Type', 'Fee Amount', 'Status', 'Payment Reference', 'Action']}>
            {list.map((r) => (
              <tr key={r.id}>
                <td className="font-medium">{r.startup_name}</td>
                <td className="text-xs">{r.evaluation_type.replaceAll('_', ' ')}</td>
                <td className="text-xs">{money(r.fee_amount)}</td>
                <td><Pill tone={statusTone(r.fee_status) as 'success' | 'warning' | 'danger' | 'muted'}>{r.fee_status}</Pill></td>
                <td className="font-mono text-xs">{r.fee_reference || '—'}</td>
                <td>
                  <Button size="sm" variant="outline" onClick={() => {
                    const amt = window.prompt('Fee amount (₹):', String(r.fee_amount || 0));
                    if (amt === null) return;
                    const ref = window.prompt('UTR / Receipt reference:', r.fee_reference ?? '') ?? '';
                    void run(db.from('rm_jury_requests').update({ fee_amount: Number(amt) || 0, fee_status: 'verified', fee_reference: ref.trim() || null }).eq('id', r.id), 'Fee reconciled', () => void refresh());
                  }}>Verify Fee</Button>
                </td>
              </tr>
            ))}
          </Table>
        ) : <Empty>No valuation or jury fee records yet.</Empty>}
      </Q>
    </Panel>
  );
}

export function SupportEscalationMatrixDesk({ uid }: { uid: string }) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ['jury-tagging'] });
  const list = useQ<SupportEsc[]>(['support-esc'], () => rows(db.from('support_escalations').select('*').order('created_at', { ascending: false })));
  const [form, setForm] = useState({ ticket_ref: '', module: 'startup', category: 'General Query', level: 'L1' as SupportLevel, target_department: 'support', summary: '', coordination_notes: '' });

  return (
    <div className="space-y-4">
      <Panel title="Central Support Routing & L1/L2/L3 Escalation Matrix">
        <p className="mb-3 text-xs text-muted-foreground">Support coordinates and routes tickets across Startup, Investor, RM, Jury, Mentor and Funding desks. Support does not make commercial, valuation or approval decisions.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Ticket / Deal Ref"><input className={inputCls} value={form.ticket_ref} onChange={(e) => setForm({ ...form, ticket_ref: e.target.value })} placeholder="TKT-101 or DEAL-000001" /></Field>
          <Field label="Module"><select className={inputCls} value={form.module} onChange={(e) => setForm({ ...form, module: e.target.value })}>{SUPPORT_MODULES.map((m) => <option key={m} value={m}>{m.toUpperCase()}</option>)}</select></Field>
          <Field label="Escalation Level">
            <select className={inputCls} value={form.level} onChange={(e) => {
              const lv = e.target.value as SupportLevel;
              setForm({ ...form, level: lv, target_department: SUPPORT_ESCALATION_LEVELS[lv].target });
            }}>
              {(Object.keys(SUPPORT_ESCALATION_LEVELS) as SupportLevel[]).map((k) => <option key={k} value={k}>{SUPPORT_ESCALATION_LEVELS[k].label} ({slaHoursForLevel(k)}h SLA)</option>)}
            </select>
          </Field>
          <Field label="Target Department">
            <select className={inputCls} value={form.target_department} onChange={(e) => setForm({ ...form, target_department: e.target.value })}>
              <option value="support">Support</option><option value="sales_rm">Sales / RM</option><option value="jury">Jury</option><option value="finance">Finance</option><option value="legal">Legal</option><option value="admin">Administrator</option>
            </select>
          </Field>
          <Field label="Category"><input className={inputCls} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></Field>
          <Field label="Issue Summary"><input className={inputCls} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} placeholder="Brief issue description" /></Field>
        </div>
        <div className="mt-3"><Button onClick={() => {
          if (!form.ticket_ref.trim() || !form.summary.trim()) { toast.error('Enter ticket reference and summary'); return; }
          void run(db.from('support_escalations').insert({ ...form, ticket_ref: form.ticket_ref.trim(), summary: form.summary.trim(), sla_hours: slaHoursForLevel(form.level), created_by: uid }), 'Escalation routed', () => { setForm({ ...form, ticket_ref: '', summary: '' }); void refresh(); });
        }}>Route / Escalate Ticket</Button></div>
      </Panel>
      <Panel title="Routed & Escalated Support Matrix">
        <Q q={list}>
          {(items) => items.length ? (
            <Table head={['Ref', 'Module', 'Level', 'SLA', 'Target Dept', 'Summary', 'Status']}>
              {items.map((x) => (
                <tr key={x.id}>
                  <td className="font-mono text-xs">{x.ticket_ref}</td>
                  <td className="text-xs uppercase">{x.module}</td>
                  <td><Pill tone={x.level === 'L3' ? 'danger' : x.level === 'L2' ? 'warning' : 'muted'}>{x.level}</Pill></td>
                  <td className="text-xs">{x.sla_hours}h</td>
                  <td className="text-xs uppercase">{x.target_department}</td>
                  <td className="text-xs">{x.summary}</td>
                  <td>
                    <select className={inputCls} value={x.status} onChange={(e) => void run(db.from('support_escalations').update({ status: e.target.value, updated_at: new Date().toISOString() }).eq('id', x.id), 'Status updated', () => void refresh())}>
                      <option value="open">Open</option><option value="in_progress">In Progress</option><option value="escalated">Escalated</option><option value="resolved">Resolved</option>
                    </select>
                  </td>
                </tr>
              ))}
            </Table>
          ) : <Empty>No routed escalations yet.</Empty>}
        </Q>
      </Panel>
    </div>
  );
}