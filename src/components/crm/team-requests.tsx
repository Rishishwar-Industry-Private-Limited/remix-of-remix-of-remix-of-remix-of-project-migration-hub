import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../ui/dialog';
import { ErrorNote, Field, inputCls } from '../work/common';
import { LoginSetupFields } from '../accounts/login-setup';
import { MemberSalaryField } from './member-salary-field';
import type { LoginSetup } from '@/lib/accounts/logins';
import type { TeamMember } from '@/lib/crm/hierarchy';
import { roleNames } from '@/lib/crm/hierarchy';
import { requestSalesMember } from '@/lib/crm/sales-team.functions';
import { managerChoices, reportsTo, rolesManagerCanAdd, type SalesEmployeeRole } from '@/lib/crm/sales-team';

/** BDM / ASM / SM / SSM add an employee below them. The person has no access until Admin or HR verifies them. */
export function AddTeamMemberDialog({ open, onClose, myRole, me, members, name, rawRules }: { open: boolean; onClose: () => void; myRole: string; me: string; members: TeamMember[]; name: (id: string | null) => string; rawRules: Record<string, unknown> | null }) {
  const roles = rolesManagerCanAdd(myRole);
  const [role, setRole] = useState<SalesEmployeeRole>(roles[roles.length - 1] ?? 'BDE');
  const [setup, setSetup] = useState<LoginSetup>({ verify: true }); const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null);
  const qc = useQueryClient(); const request = useServerFn(requestSalesMember);
  const need = reportsTo(role); const choices = managerChoices(role, me, members);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; const f = new FormData(form); const v = (k: string) => String(f.get(k) ?? '').trim();
    setBusy(true); setErr(null);
    try {
      await request({ data: { email: v('email'), fullName: v('fullName'), employeeCode: v('employeeCode'), phone: v('phone'), joiningDate: v('joiningDate'), role,
        ...(v('managerId') ? { managerId: v('managerId') } : {}), ...(v('monthlySalary') ? { monthlySalary: Number(v('monthlySalary')) } : {}), setup } });
      toast.success(`${v('fullName')} added. Admin or HR must verify them before they get access.`);
      form.reset(); setSetup({ verify: true }); void qc.invalidateQueries({ queryKey: ['crm-pending-members'] }); void qc.invalidateQueries({ queryKey: ['crm'] }); onClose();
    } catch (x) { setErr(x); } finally { setBusy(false); }
  }
  return <Dialog open={open} onOpenChange={o => { if (!o) onClose(); }}><DialogContent className="dash-shell max-h-[90vh] overflow-y-auto bg-background text-foreground sm:max-w-xl">
    <DialogHeader><DialogTitle>Add team member</DialogTitle></DialogHeader>
    <p className="text-sm text-muted-foreground">They get no access until Administrator or HR verifies them. You will get a notification when that happens.</p>
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={e => void submit(e)}>
      <Field label="Job role"><select className={inputCls} value={role} onChange={e => setRole(e.target.value as SalesEmployeeRole)}>{roles.map(r => <option key={r} value={r}>{r} — {roleNames[r]}</option>)}</select></Field>
      <Field label={`Reports to (${need ?? '—'})`}><select key={role} name="managerId" className={inputCls}>{choices.map(id => <option key={id} value={id}>{id === me ? `Me (${name(id)})` : name(id)}</option>)}</select></Field>
      <Field label="Email"><input name="email" type="email" required className={inputCls} /></Field>
      <Field label="Full name"><input name="fullName" required maxLength={120} className={inputCls} /></Field>
      <Field label="Employee code" hint="Leave blank — created automatically"><input name="employeeCode" maxLength={40} className={inputCls} /></Field>
      <Field label="Phone"><input name="phone" type="tel" maxLength={30} className={inputCls} /></Field>
      <Field label="Joining date"><input name="joiningDate" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} className={inputCls} /></Field>
      <MemberSalaryField key={`salary-${role}`} role={role} rawRules={rawRules} className="sm:col-span-2" />
      <LoginSetupFields value={setup} onChange={setSetup} idPrefix="team-request" className="sm:col-span-2" />
      {!choices.length && <p className="text-sm text-[var(--dash-warning)] sm:col-span-2">Nobody active in your team can be the {need} for this person yet.</p>}
      <div className="sm:col-span-2"><ErrorNote error={err} /><Button disabled={busy || !choices.length}>{busy ? 'Saving…' : 'Send for verification'}</Button></div>
    </form>
  </DialogContent></Dialog>;
}
