import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { loginSetupSchema } from '../accounts/logins';
import { rolesManagerCanAdd, salesEmployeeRoles } from './sales-team';
import { setupAwareMessage } from '../setup-missing';

const text = z.string().trim().min(1).max(120);
const requestSchema = z.object({
  email: z.string().trim().email(), fullName: text, employeeCode: z.string().trim().max(40).default(''), phone: z.string().trim().max(30),
  joiningDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), role: z.enum(salesEmployeeRoles), managerId: z.string().uuid().optional(),
  monthlySalary: z.number().min(0).max(1e8).optional(), setup: loginSetupSchema.optional(),
});

/** After a sales employee is switched on: salary from the proposal (if none yet) and BDE/BDM referral access, as Admin onboarding does. */
async function finishActivation(admin: SupabaseClient, userId: string, o: { role: string; code: string; managerId: string | null; salary: number | null; joiningDate: string | null; actorId: string }) {
  if (o.salary && o.salary > 0) {
    const { data: pay } = await admin.from('hr_salary_structures').select('user_id').eq('user_id', userId).maybeSingle();
    if (!pay) await admin.from('hr_salary_structures').insert({ user_id: userId, monthly_gross: o.salary, basic: o.salary, hra: 0, allowances: 0, deductions: 0, effective_from: o.joiningDate ?? new Date().toISOString().slice(0, 10), note: 'Proposed by the manager, verified', updated_by: o.actorId });
  }
  if (o.role === 'BDE' || o.role === 'BDM') {
    const { data: staff } = await admin.from('education_staff_access').select('user_id').eq('user_id', userId).maybeSingle();
    const code = o.code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (!staff && code.length >= 3) {
      const { data: mgr } = o.managerId && o.role === 'BDE' ? await admin.from('education_staff_access').select('user_id').eq('user_id', o.managerId).eq('designation', 'BDM').eq('active', true).maybeSingle() : { data: null };
      const { error } = await admin.from('education_staff_access').insert({ user_id: userId, designation: o.role, referral_code: code, manager_id: mgr ? o.managerId : null, active: true });
      if (error) console.error('education_staff_access on verify', error.code, error.message);
    }
  }
}

/** BDM / ASM / SM / SSM add someone below them. The login is made, but the person gets no access until Admin or HR verifies. */
export const requestSalesMember = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => requestSchema.parse(v)).handler(async ({ context, data }) => {
  const { data: role } = await context.supabase.rpc('crm_role');
  if (!rolesManagerCanAdd(String(role ?? '')).includes(data.role)) throw new Error(`As ${String(role ?? 'this account')} you cannot add a ${data.role}.`);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const admin = supabaseAdmin as unknown as SupabaseClient;
  const { ensureLogin, findUserByEmail } = await import('../accounts/logins.server');
  // An account that already exists is never changed by a manager (no password, no email verification).
  const existing = await findUserByEmail(admin, data.email);
  const login = await ensureLogin(admin, { email: data.email, fullName: data.fullName, setup: existing ? { verify: false } : (data.setup ?? { verify: true }), actorId: context.userId, purpose: 'crm' });
  const { error } = await context.supabase.rpc('crm_request_member', { _user_id: login.userId, _input: { ...data, setup: undefined, designation: data.role } });
  if (error) throw new Error(setupAwareMessage(error, error.message?.replace(/^.*?:\s*/, '') || 'The employee could not be added.'));
  return { ok: true, created: login.created };
});

/** Admin or HR approves (access switches on) or rejects someone a manager added. */
export const verifySalesMember = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ userId: z.string().uuid(), approve: z.boolean(), note: z.string().trim().max(300).default('') }).parse(v)).handler(async ({ context, data }) => {
  const [{ data: isAdmin }, { data: hr }] = await Promise.all([context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' }), context.supabase.rpc('hr_staff')]);
  if (!isAdmin && !hr) throw new Error('Only Admin or HR can verify employees.');
  const { data: pending, error: pendingError } = await context.supabase.rpc('crm_pending_members');
  if (pendingError) throw new Error(setupAwareMessage(pendingError, 'Could not load who is waiting for verification.'));
  const row = (pending ?? []).find(p => p.user_id === data.userId);
  if (!row) throw new Error('This person is not waiting for verification.');
  const { error } = await context.supabase.rpc('crm_verify_member', { _user_id: data.userId, _approve: data.approve, _note: data.note });
  if (error) throw new Error(setupAwareMessage(error, error.message || 'Could not save the decision.'));
  if (data.approve) {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const admin = supabaseAdmin as unknown as SupabaseClient;
    // Admin/HR vouch for the person, so the email counts as verified too.
    await admin.auth.admin.updateUserById(data.userId, { email_confirm: true }).then(() => undefined, () => undefined);
    await finishActivation(admin, data.userId, { role: row.role, code: row.employee_code, managerId: row.manager_id, salary: row.proposed_salary === null ? null : Number(row.proposed_salary), joiningDate: row.joining_date, actorId: context.userId });
  }
  return { ok: true };
});

/** Admin only: promote / change role, change who someone reports to (team mapping), switch access on or off. */
export const updateSalesMember = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ userId: z.string().uuid(), role: z.enum([...salesEmployeeRoles, 'JBDE', 'sales', 'support']), managerId: z.string().uuid().nullable(), active: z.boolean() }).parse(v)).handler(async ({ context, data }) => {
  const { data: isAdmin } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
  if (!isAdmin) throw new Error('Only the admin can promote or move sales employees.');
  const { error } = await context.supabase.rpc('crm_admin_update_member', { _user_id: data.userId, _role: data.role, _manager: data.managerId as string, _active: data.active });
  if (error) throw new Error(setupAwareMessage(error, error.message || 'Could not save the change.'));
  if (data.active && (data.role === 'BDE' || data.role === 'BDM')) {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const admin = supabaseAdmin as unknown as SupabaseClient;
    const { data: staff } = await admin.from('education_staff_access').select('user_id').eq('user_id', data.userId).maybeSingle();
    if (staff) await admin.from('education_staff_access').update({ designation: data.role }).eq('user_id', data.userId);
    else {
      const { data: p } = await admin.from('crm_employee_profiles').select('employee_code').eq('user_id', data.userId).maybeSingle();
      await finishActivation(admin, data.userId, { role: data.role, code: p?.employee_code ?? '', managerId: data.managerId, salary: null, joiningDate: null, actorId: context.userId });
    }
  }
  return { ok: true };
});
