import { z } from 'zod';
import { referralForms } from '@/lib/referral';

export const departments = ['Sales', 'HR', 'Support', 'Accounts', 'Finance', 'Research', 'Marketing', 'Ventures', 'Investment', 'Mentor Management'] as const;
export type CompanyStaff = { user_id: string; full_name: string; department: string; active: boolean };
const field = z.object({ id: z.string(), label: z.string().trim().min(1), type: z.enum(['text', 'email', 'tel', 'number', 'date', 'textarea', 'select', 'file']), required: z.boolean(), options: z.string() });
const stage = z.object({ id: z.string(), name: z.string().trim().min(1), kind: z.enum(['review', 'evaluation', 'jury', 'approval']), department: z.string().min(1), evaluator: z.string(), approver: z.string().min(1) });
export const formDraftSchema = z.object({ id: z.string(), name: z.string().trim().min(1), source: z.string(), department: z.string().min(1), juryRequired: z.boolean(), evaluationRequired: z.boolean(), fields: z.array(field), stages: z.array(stage), jury: z.array(z.string()) });
export type FormDraft = z.infer<typeof formDraftSchema>;
export function eligibleJuryStaff(staff: CompanyStaff[]): CompanyStaff[] {
  return [...new Map(staff.filter(s => s.active && s.user_id).map(s => [s.user_id, s])).values()];
}
export function validateDraft(draft: FormDraft, staff: CompanyStaff[]): string | null {
  const parsed = formDraftSchema.safeParse(draft);
  if (!parsed.success) return 'Complete form, field and stage names.';
  if (draft.source === 'education' && (draft.juryRequired || draft.evaluationRequired || draft.stages.some(s => s.kind === 'jury' || s.kind === 'evaluation'))) return 'Education Support has no jury or evaluation stages.';
  const allowed = new Set(eligibleJuryStaff(staff).map(s => s.user_id));
  if (draft.jury.some(id => !allowed.has(id))) return 'Select active company staff only for the jury.';
  if (draft.stages.some(s => (s.evaluator && !allowed.has(s.evaluator)) || (s.approver !== 'primary-admin' && s.approver !== 'department-manager' && !allowed.has(s.approver)))) return 'Select an active staff evaluator or approver.';
  return null;
}
export function initialFormDrafts(): FormDraft[] {
  return [...referralForms, { key: 'careers', label: 'Careers application', path: '/careers' }, { key: 'contact', label: 'Contact enquiry', path: '/contact' }, { key: 'services', label: 'Our Services enquiry', path: '/services' }].map(f => ({ id: f.key, name: f.label, source: f.key, department: f.key === 'careers' ? 'HR' : 'Sales', juryRequired: false, evaluationRequired: false, fields: [], stages: [], jury: [] }));
}
export const draftsKey = (uid: string) => `riloyd-form-configuration-drafts:${uid}`;
