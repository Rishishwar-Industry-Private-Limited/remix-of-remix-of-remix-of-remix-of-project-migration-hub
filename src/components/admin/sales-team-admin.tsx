import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Empty, ErrorNote, Field, inputCls, Loading, Panel, Pill, Table, Td } from '@/components/work/common';
import { LoginSetupFields } from '@/components/accounts/login-setup';
import { MemberSalaryField } from '@/components/crm/member-salary-field';
import type { LoginSetup } from '@/lib/accounts/logins';
import { saveCrmMember } from '@/lib/crm.functions';
import { updateSalesMember, verifySalesMember } from '@/lib/crm/sales-team.functions';
import { isPendingMember, isSalesEmployeeRole, reportsTo, salesEmployeeRoles, salesJobRoles, type SalesEmployeeRole } from '@/lib/crm/sales-team';
import { roleNames } from '@/lib/crm/hierarchy';

type Member = { user_id: string; role: string; manager_id: string | null; active: boolean; requested_by: string | null; verified_at: string | null };
type Profile = { user_id: string; full_name: string; employee_code: string; phone: string; designation: string };

const roleText = (r: string) => `${r} — ${roleNames[r] ?? r}`;
const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

function useSalesTeam() {
  return useQuery({ queryKey: ['admin-sales-team'], queryFn: async () => {
    const [m, p, rules] = await Promise.all([
      supabase.from('crm_memberships').select('*'), supabase.from('crm_employee_profiles').select('user_id,full_name,employee_code,phone,designation'),
      supabase.from('crm_salary_rules').select('*').eq('id', true).maybeSingle(),
    ]);
    if (m.error) throw m.error;
    return { members: (m.data ?? []) as Member[], profiles: (p.data ?? []) as Profile[], rules: (rules.data ?? null) as Record<string, unknown> | null };
  } });
}

/** Admin → Departments & access → Sales (and Admin → Sales team): add, verify, promote and map the sales team. */
export function SalesTeamAdmin() {
  const q = useSalesTeam();
  return <div className="grid gap-5">
    <AddSalesEmployee data={q.data} />
    <PendingSalesMembers canDecide />
    <SalesTeamTable data={q.data} loading={q.isPending} error={q.error} />
  </div>;
}

function AddSalesEmployee({ data }: { data: ReturnType<typeof useSalesTeam>['data'] }) {
  const qc = useQueryClient(); const save = useServerFn(saveCrmMember);
  const [role, setRole] = useState<string>('BDE'); const [setup, setSetup] = useState<LoginSetup>({ verify: true });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null);
  const name = (id: string) => data?.profiles.find(p => p.user_id === id)?.full_name ?? 'Employee';
  const need = isSalesEmployeeRole(role) ? reportsTo(role) : null;
  const managers = (data?.members ?? []).filter(m => m.active && m.role === need);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!isSalesEmployeeRole(role)) return;
    const form = e.currentTarget; const f = new FormData(form); const v = (k: string) => String(f.get(k) ?? '').trim();
    setBusy(true); setErr(null);
    try {
      await save({ data: { email: v('email'), fullName: v('fullName'), employeeCode: v('employeeCode'), phone: v('phone'), designation: roleNames[role] ?? role, photoUrl: '', joiningDate: v('joiningDate'), role,
        active: true, ...(v('managerId') ? { managerId: v('managerId') } : {}), ...(v('monthlySalary') ? { monthlySalary: Number(v('monthlySalary')) } : {}), setup } });
      toast.success(`${v('fullName')} added as ${role}.`); form.reset(); setSetup({ verify: true });
      void qc.invalidateQueries({ queryKey: ['admin-sales-team'] });
    } catch (x) { setErr(x); } finally { setBusy(false); }
  }
  return <Panel title="Sales department: add employee">
    <p className="mb-3 text-sm text-muted-foreground">Only Administrator adds BDE, BDM, ASM, SM and SSM here; they get access at once. Managers can add people in their own team from the CRM, but those wait for Administrator or HR to verify them.</p>
    <form className="grid gap-3 sm:grid-cols-3" onSubmit={e => void submit(e)}>
      <Field label="Job role"><select className={inputCls} value={role} onChange={e => setRole(e.target.value)}>{salesJobRoles.map(r => <option key={r.key} value={r.key}>{r.label}</option>)}</select></Field>
      {role === 'volunteer' ? <p className="self-end text-sm text-muted-foreground sm:col-span-2">Volunteers are added from <b>People → Volunteers</b> here in Administrator, and by any BDE, BDM, ASM, SM or SSM from <b>CRM → My volunteers</b> (the volunteer then belongs to them).</p> : <>
        <Field label="Email"><input name="email" type="email" required className={inputCls} /></Field>
        <Field label="Full name"><input name="fullName" required maxLength={120} className={inputCls} /></Field>
        <Field label="Employee code" hint="Leave blank — created automatically"><input name="employeeCode" maxLength={40} className={inputCls} /></Field>
        <Field label="Phone"><input name="phone" type="tel" maxLength={30} className={inputCls} /></Field>
        <Field label="Joining date"><input name="joiningDate" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} className={inputCls} /></Field>
        <Field label={need ? `Reports to (${need})` : 'Reports to'}><select key={role} name="managerId" className={inputCls} disabled={!need}><option value="">{need ? 'No manager yet' : 'Admin (SSM is the top level)'}</option>{managers.map(m => <option key={m.user_id} value={m.user_id}>{name(m.user_id)}</option>)}</select></Field>
        <MemberSalaryField key={`salary-${role}`} role={role} rawRules={data?.rules} showFormula className="sm:col-span-2" />
        <LoginSetupFields value={setup} onChange={setSetup} idPrefix="sales-login" className="sm:col-span-3" />
        <div><Button disabled={busy}>{busy ? 'Saving…' : `Add ${role}`}</Button></div>
      </>}
    </form>
    <ErrorNote error={err} />
  </Panel>;
}

function SalesTeamTable({ data, loading, error }: { data: ReturnType<typeof useSalesTeam>['data']; loading: boolean; error: unknown }) {
  const qc = useQueryClient(); const update = useServerFn(updateSalesMember);
  const [edit, setEdit] = useState<Record<string, { role: string; managerId: string; active: boolean }>>({});
  const [busy, setBusy] = useState(''); const [f, setF] = useState('');
  if (loading) return <Panel title="Sales team, promotions & team mapping"><Loading /></Panel>;
  const profile = (id: string | null) => data?.profiles.find(p => p.user_id === id);
  const name = (id: string | null) => profile(id)?.full_name ?? '—';
  const members = (data?.members ?? []).filter(m => !isPendingMember(m) && m.role !== 'support')
    .filter(m => !f || `${name(m.user_id)} ${profile(m.user_id)?.employee_code ?? ''} ${m.role}`.toLowerCase().includes(f.toLowerCase()))
    .sort((a, b) => salesEmployeeRoles.indexOf(a.role as SalesEmployeeRole) - salesEmployeeRoles.indexOf(b.role as SalesEmployeeRole) || name(a.user_id).localeCompare(name(b.user_id)));
  const save = async (m: Member) => {
    const e = edit[m.user_id] ?? { role: m.role, managerId: m.manager_id ?? '', active: m.active };
    setBusy(m.user_id);
    try { await update({ data: { userId: m.user_id, role: e.role as SalesEmployeeRole, managerId: e.managerId || null, active: e.active } }); toast.success(`${name(m.user_id)} saved.`); setEdit(({ [m.user_id]: _, ...rest }) => rest); void qc.invalidateQueries({ queryKey: ['admin-sales-team'] }); }
    catch (x) { toast.error(x instanceof Error ? x.message : 'Could not save.'); } finally { setBusy(''); }
  };
  return <Panel title={`Sales team, promotions & team mapping (${members.length})`} actions={<input aria-label="Search sales team" placeholder="Search name, code or role" className={`${inputCls} w-56`} value={f} onChange={e => setF(e.target.value)} />}>
    <p className="mb-3 text-sm text-muted-foreground">Promote someone by changing their role (for example BDE → BDM), then choose who they report to. People who report to them stay in their team. Every change is logged.</p>
    <ErrorNote error={error} />
    {!members.length ? <Empty>No sales employees yet.</Empty> : <Table head={['Employee', 'Role', 'Reports to', 'Access', '']}>{members.map(m => {
      const e = edit[m.user_id] ?? { role: m.role, managerId: m.manager_id ?? '', active: m.active };
      const need = isSalesEmployeeRole(e.role) ? reportsTo(e.role) : e.role === 'JBDE' ? 'BDE' : 'BDM';
      const choices = (data?.members ?? []).filter(x => x.active && x.role === need && x.user_id !== m.user_id);
      const changed = e.role !== m.role || (e.managerId || null) !== m.manager_id || e.active !== m.active;
      const set = (patch: Partial<typeof e>) => setEdit(s => ({ ...s, [m.user_id]: { ...e, ...patch } }));
      return <tr key={m.user_id}>
        <Td><b>{name(m.user_id)}</b><span className="block text-xs text-muted-foreground">{profile(m.user_id)?.employee_code}</span></Td>
        <Td><select aria-label={`${name(m.user_id)} role`} className={`${inputCls} h-8 w-auto text-xs`} value={e.role} onChange={x => set({ role: x.target.value, managerId: '' })}>
          {[...salesEmployeeRoles, ...(isSalesEmployeeRole(m.role) ? [] : [m.role])].map(r => <option key={r} value={r}>{roleText(r)}</option>)}</select></Td>
        <Td><select aria-label={`${name(m.user_id)} reports to`} className={`${inputCls} h-8 w-auto text-xs`} value={e.managerId} disabled={!need} onChange={x => set({ managerId: x.target.value })}>
          <option value="">{need ? `No ${need} yet` : 'Admin (top level)'}</option>{choices.map(c => <option key={c.user_id} value={c.user_id}>{name(c.user_id)} · {c.role}</option>)}</select></Td>
        <Td><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={e.active} onChange={x => set({ active: x.target.checked })} />{e.active ? <Pill tone="success">Active</Pill> : <Pill tone="muted">Inactive</Pill>}</label></Td>
        <Td>{changed && <Button size="sm" disabled={busy === m.user_id} onClick={() => void save(m)}>Save</Button>}</Td>
      </tr>; })}</Table>}
  </Panel>;
}

type Pending = { user_id: string; email: string; full_name: string; employee_code: string; phone: string; role: string; manager_name: string; requester_name: string; requested_at: string | null; proposed_salary: number | null };

/** People added by a manager, waiting for Admin or HR. With `canDecide` (Admin/HR) they can be approved or rejected; managers only see the list. */
export function PendingSalesMembers({ canDecide = false }: { canDecide?: boolean }) {
  const qc = useQueryClient(); const verify = useServerFn(verifySalesMember); const [busy, setBusy] = useState('');
  const q = useQuery({ queryKey: ['crm-pending-members'], queryFn: async () => { const { data, error } = await supabase.rpc('crm_pending_members'); if (error) throw error; return (data ?? []) as Pending[]; } });
  const decide = async (p: Pending, approve: boolean) => {
    const note = approve ? '' : (window.prompt(`Reason for not approving ${p.full_name} (optional, the manager sees it)`) ?? null);
    if (note === null) return;
    if (approve && !window.confirm(`Verify ${p.full_name} as ${p.role}? They get CRM access at once.`)) return;
    setBusy(p.user_id);
    try { await verify({ data: { userId: p.user_id, approve, note } }); toast.success(approve ? `${p.full_name} verified. They can sign in now.` : 'Request removed.');
      await Promise.all([qc.invalidateQueries({ queryKey: ['crm-pending-members'] }), qc.invalidateQueries({ queryKey: ['admin-sales-team'] }), qc.invalidateQueries({ queryKey: ['crm'] })]); }
    catch (x) { toast.error(x instanceof Error ? x.message : 'Could not save the decision.'); } finally { setBusy(''); }
  };
  const list = q.data ?? [];
  return <Panel title={`Waiting for verification (${list.length})`}>
    <p className="mb-3 text-sm text-muted-foreground">{canDecide ? 'Employees added by a BDM, ASM, SM or SSM. They have no access at all until you verify them.' : 'People you or your team added. They get access only after Admin or HR verifies them.'}</p>
    {q.isPending ? <Loading /> : q.error ? <ErrorNote error={q.error} /> : !list.length ? <Empty>Nobody is waiting.</Empty> :
      <Table head={['Employee', 'Role', 'Reports to', 'Added by', 'Proposed salary', ...(canDecide ? [''] : [])]}>{list.map(p => <tr key={p.user_id}>
        <Td><b>{p.full_name}</b><span className="block text-xs text-muted-foreground">{p.email}{p.employee_code ? ` · ${p.employee_code}` : ''}{p.phone ? ` · ${p.phone}` : ''}</span></Td>
        <Td>{roleText(p.role)}</Td><Td>{p.manager_name || '—'}</Td>
        <Td>{p.requester_name || '—'}<span className="block text-xs text-muted-foreground">{p.requested_at ? new Date(p.requested_at).toLocaleDateString('en-IN') : ''}</span></Td>
        <Td className="tabular-nums">{p.proposed_salary ? inr(Number(p.proposed_salary)) : '—'}</Td>
        {canDecide && <Td><div className="flex gap-1"><Button size="sm" disabled={busy === p.user_id} onClick={() => void decide(p, true)}>Verify</Button><Button size="sm" variant="ghost" disabled={busy === p.user_id} onClick={() => void decide(p, false)}>Reject</Button></div></Td>}
      </tr>)}</Table>}
  </Panel>;
}
