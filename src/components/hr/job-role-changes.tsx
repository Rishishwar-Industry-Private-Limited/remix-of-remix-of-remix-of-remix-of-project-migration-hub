import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Panel, Table, Td, Pill, Field, inputCls, areaCls, ErrorNote, Loading, Empty } from '@/components/work/common';
import { departmentNames, managerRoleFor, needsAdminApproval, roleLabel, roleOptions, type RoleTrack } from '@/lib/hr/job-roles';

type SalesPerson = { userId: string; name: string; role: string; managerId: string | null; managerName: string | null; teamCount: number };
type DeptPerson = { userId: string; name: string; department: string; role: string };
type Person = { key: string; userId: string; name: string; track: RoleTrack; department: string | null; role: string; where: string; managerId: string | null; detail: string };

const when = (iso: string | null) => iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—';

export function JobRoleChanges() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState({ toRole: '', manager: '', reason: '' });
  const [busy, setBusy] = useState(false); const [error, setError] = useState<unknown>(null); const [notice, setNotice] = useState('');
  const me = useQuery({ queryKey: ['job-role-me'], queryFn: async () => {
    const { data: u } = await supabase.auth.getUser(); const uid = u.user?.id ?? '';
    const { data } = await supabase.rpc('has_role', { _user_id: uid, _role: 'admin' });
    return { uid, isAdmin: !!data };
  } });
  const people = useQuery({ queryKey: ['job-role-people'], queryFn: async () => {
    const { data, error } = await supabase.rpc('job_role_people'); if (error) throw error;
    return data as { sales: SalesPerson[]; departments: DeptPerson[] };
  } });
  const changes = useQuery({ queryKey: ['job-role-changes'], queryFn: async () => {
    const { data, error } = await supabase.from('job_role_changes').select('*').order('requested_at', { ascending: false }).limit(100); if (error) throw error;
    return data;
  } });
  const sales = people.data?.sales ?? [];
  const names = useMemo(() => new Map([...(people.data?.sales ?? []), ...(people.data?.departments ?? [])].map(p => [p.userId, p.name])), [people.data]);
  const list: Person[] = useMemo(() => [
    ...(people.data?.sales ?? []).map(p => ({ key: `s-${p.userId}`, userId: p.userId, name: p.name, track: 'sales' as const, department: null, role: p.role, where: 'Sales', managerId: p.managerId, detail: `${p.managerName ? `Reports to ${p.managerName}` : 'Reports to Admin'}${p.teamCount ? ` · team of ${p.teamCount}` : ''}` })),
    ...(people.data?.departments ?? []).map(p => ({ key: `d-${p.userId}-${p.department}`, userId: p.userId, name: p.name, track: 'department' as const, department: p.department, role: p.role, where: departmentNames[p.department] ?? p.department, managerId: null, detail: '' })),
  ].filter(p => !search.trim() || `${p.name} ${p.where} ${p.role}`.toLowerCase().includes(search.trim().toLowerCase())), [people.data, search]);
  const isAdmin = !!me.data?.isAdmin;
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ['job-role-people'] }), qc.invalidateQueries({ queryKey: ['job-role-changes'] })]);

  async function submit(p: Person) {
    setBusy(true); setError(null); setNotice('');
    try {
      const { data, error } = await supabase.rpc('job_role_change_request', { _user: p.userId, _track: p.track, _department: p.department ?? '', _to_role: form.toRole, _reason: form.reason, ...(p.track === 'sales' && form.manager ? { _manager: form.manager } : {}) });
      if (error) throw error;
      const r = data as { code: string; status: string };
      setNotice(r.status === 'approved' ? `${p.name} is now ${roleLabel(p.track, form.toRole)} (${r.code}).` : `Sent to Admin for approval (${r.code}).`);
      setOpen(null); await refresh();
    } catch (e) { setError(e); } finally { setBusy(false); }
  }
  async function decide(id: string, approve: boolean) {
    const note = approve ? '' : (window.prompt('Reason for rejecting (optional)') ?? '');
    setBusy(true); setError(null); setNotice('');
    try {
      const { error } = await supabase.rpc('job_role_change_decide', { _id: id, _approve: approve, _note: note }); if (error) throw error;
      setNotice(approve ? 'Approved and applied.' : 'Rejected.'); await refresh();
    } catch (e) { setError(e); } finally { setBusy(false); }
  }

  const pending = (changes.data ?? []).filter(c => c.status === 'pending');
  return <div className="grid gap-5">
    <ErrorNote error={error ?? people.error ?? changes.error} />{notice && <p role="status" className="text-sm text-primary">{notice}</p>}
    <Panel title={`Waiting for Admin approval (${pending.length})`}>
      {!pending.length ? <Empty>No role changes waiting.</Empty> : <div className="divide-y divide-border">{pending.map(c => <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
        <div><b>{names.get(c.user_id) ?? 'Staff'}</b> · {c.track === 'sales' ? 'Sales' : departmentNames[c.department ?? ''] ?? c.department} · {roleLabel(c.track as RoleTrack, c.from_role)} → <b>{roleLabel(c.track as RoleTrack, c.to_role)}</b> <Pill tone={c.direction === 'promotion' ? 'success' : 'warning'}>{c.direction}</Pill>
          <p className="text-muted-foreground">{c.code} · asked by {names.get(c.requested_by) ?? 'HR'} · {when(c.requested_at)}{c.new_manager ? ` · new manager ${names.get(c.new_manager) ?? ''}` : ''}</p><p>{c.reason}</p></div>
        {isAdmin ? <div className="flex gap-2"><Button size="sm" disabled={busy} onClick={() => void decide(c.id, true)}>Approve</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => void decide(c.id, false)}>Reject</Button></div> : <Pill tone="warning">Waiting for Administrator</Pill>}
      </div>)}</div>}
    </Panel>
    <Panel title="Promote or demote" actions={<input className={`${inputCls} w-56`} placeholder="Search name or role" aria-label="Search people" value={search} onChange={e => setSearch(e.target.value)} />}>
      <p className="mb-3 text-sm text-muted-foreground">{needsAdminApproval(isAdmin) ? 'Your changes go to Admin for approval before they apply.' : 'As Admin, your changes apply at once.'} Sales: JBDE → BDE → BDM → ASM → SM → SSM. Departments: Executive → Manager → Senior Manager.</p>
      {people.isPending ? <Loading /> : !list.length ? <Empty>No employees with a job role yet.</Empty> : <div className="divide-y divide-border">{list.map(p => {
        const isOpen = open === p.key; const opts = roleOptions(p.track, p.role);
        const mgrRole = p.track === 'sales' && form.toRole ? managerRoleFor(form.toRole) : null;
        const mgrs = mgrRole ? sales.filter(s => s.role === mgrRole && s.userId !== p.userId) : [];
        const self = p.userId === me.data?.uid && !isAdmin;
        return <section key={p.key} className="grid gap-3 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <div><b>{p.name}</b> · {p.where} · <Pill tone="info">{roleLabel(p.track, p.role)}</Pill>{p.detail && <span className="block text-xs text-muted-foreground">{p.detail}</span>}</div>
            <Button size="sm" variant="outline" disabled={self} title={self ? 'You cannot change your own role' : undefined} onClick={() => { setOpen(isOpen ? null : p.key); setForm({ toRole: '', manager: p.managerId ?? '', reason: '' }); }}>{isOpen ? 'Cancel' : 'Change role'}</Button>
          </div>
          {isOpen && <form className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); void submit(p); }}>
            <Field label="New role"><select className={inputCls} required value={form.toRole} onChange={e => setForm({ ...form, toRole: e.target.value })}><option value="">Select</option>{opts.map(o => <option key={o.role} value={o.role}>{o.direction === 'promotion' ? '↑ Promote to ' : '↓ Demote to '}{o.label}</option>)}</select></Field>
            {p.track === 'sales' && form.toRole && <Field label={mgrRole ? `Reports to (${mgrRole})` : 'Reports to'}>{mgrRole ? <select className={inputCls} required value={mgrs.some(m => m.userId === form.manager) ? form.manager : ''} onChange={e => setForm({ ...form, manager: e.target.value })}><option value="">Select {mgrRole}</option>{mgrs.map(m => <option key={m.userId} value={m.userId}>{m.name}</option>)}</select> : <p className="py-2 text-sm">Administrator (SSM reports to Administrator)</p>}</Field>}
            <div className="sm:col-span-2"><Field label="Reason"><textarea className={areaCls} required minLength={5} maxLength={1000} value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} /></Field></div>
            {mgrRole && !mgrs.length && <p className="text-sm text-destructive sm:col-span-2">There is no active {mgrRole} yet for them to report to.</p>}
            <Button type="submit" className="w-fit" disabled={busy || !form.toRole}>{form.toRole && opts.find(o => o.role === form.toRole)?.direction === 'demotion' ? <ArrowDown className="size-4" /> : <ArrowUp className="size-4" />}{isAdmin ? 'Apply change' : 'Send for Admin approval'}</Button>
          </form>}
        </section>;
      })}</div>}
    </Panel>
    <Panel title="History">
      {changes.isPending ? <Loading /> : !changes.data?.filter(c => c.status !== 'pending').length ? <Empty>No role changes yet.</Empty> : <Table head={['Code', 'Person', 'Change', 'Status', 'Asked by', 'Decided']} exportName="job-role-changes">
        {changes.data.filter(c => c.status !== 'pending').map(c => <tr key={c.id}><Td className="font-mono text-xs">{c.code}</Td><Td>{names.get(c.user_id) ?? 'Staff'}<span className="block text-xs text-muted-foreground">{c.track === 'sales' ? 'Sales' : departmentNames[c.department ?? ''] ?? c.department}</span></Td>
          <Td>{roleLabel(c.track as RoleTrack, c.from_role)} → {roleLabel(c.track as RoleTrack, c.to_role)} <Pill tone={c.direction === 'promotion' ? 'success' : 'warning'}>{c.direction}</Pill><span className="block text-xs text-muted-foreground">{c.reason}</span></Td>
          <Td><Pill tone={c.status === 'approved' ? 'success' : 'danger'}>{c.status}</Pill>{c.decision_note && <span className="block text-xs text-muted-foreground">{c.decision_note}</span>}</Td><Td>{names.get(c.requested_by) ?? '—'}<span className="block text-xs text-muted-foreground">{when(c.requested_at)}</span></Td><Td>{when(c.decided_at)}</Td></tr>)}
      </Table>}
    </Panel>
  </div>;
}
