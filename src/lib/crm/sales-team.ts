/**
 * Sales department rules (browser-safe, tested). The database functions crm_onboard_member (admin),
 * crm_request_member (managers), crm_verify_member (Admin/HR) and crm_admin_update_member (admin) stay the real gate.
 *   SSM → SM → ASM → BDM → BDE → volunteers (a BDE or anyone above hires volunteers)
 */
import { downlineOf, roleNames, type TeamMember } from './hierarchy';

/** Sales employee roles, most senior first. BDE and BDM are ordinary employees like the rest. */
export const salesEmployeeRoles = ['SSM', 'SM', 'ASM', 'BDM', 'BDE'] as const;
export type SalesEmployeeRole = (typeof salesEmployeeRoles)[number];

/** Job roles shown for the Sales department, junior first (Volunteers are added from the volunteer screens). */
export const salesJobRoles: { key: 'volunteer' | SalesEmployeeRole; label: string }[] = [
  { key: 'volunteer', label: 'Volunteer' },
  ...[...salesEmployeeRoles].reverse().map(r => ({ key: r, label: `${r} — ${roleNames[r]}` })),
];

const rank = (r: string) => (salesEmployeeRoles as readonly string[]).indexOf(r);
export const isSalesEmployeeRole = (r: string | null | undefined): r is SalesEmployeeRole => !!r && rank(r) >= 0;

/** Who each role reports to (SSM reports to the admin). */
export function reportsTo(role: SalesEmployeeRole): SalesEmployeeRole | null {
  const i = rank(role); return i <= 0 ? null : salesEmployeeRoles[i - 1]!;
}

/** BDM, ASM, SM and SSM may add employees below their own level (they stay without access until verified). */
export const canAddEmployees = (role: string | null | undefined) => role === 'BDM' || role === 'ASM' || role === 'SM' || role === 'SSM';

/** Roles a manager may add: every employee role below their own. Others (BDE, admin, support) get none here. */
export function rolesManagerCanAdd(role: string | null | undefined): SalesEmployeeRole[] {
  if (!canAddEmployees(role)) return [];
  return salesEmployeeRoles.slice(rank(role!) + 1);
}

/** People a new employee of `newRole` may report to: active people of the right role who are the manager or in their team. */
export function managerChoices(newRole: SalesEmployeeRole, me: string, members: TeamMember[]): string[] {
  const need = reportsTo(newRole); if (!need) return [];
  const mine = new Set([me, ...downlineOf(me, members)]);
  return members.filter(m => m.active && m.role === need && mine.has(m.user_id)).map(m => m.user_id);
}

/** Recruitment portal: admins and HR (through their own dashboards), plus ASM, SM and SSM in the CRM. */
export const canUseRecruitment = (role: string | null | undefined) => role === 'admin' || role === 'ASM' || role === 'SM' || role === 'SSM';

/** Added by a manager and not yet verified by Admin or HR: no access at all. */
export const isPendingMember = (m: { requested_by?: string | null; verified_at?: string | null }) => Boolean(m.requested_by) && !m.verified_at;

const deptNames: Record<string, string> = { hr: 'HR', support: 'Support', accounts: 'Accounts', finance: 'Finance', research: 'Lead Research', marketing: 'Marketing' };
const levelNames: Record<string, string> = { executive: 'Executive', manager: 'Manager' };
const crmTags = new Set(['SSM', 'SM', 'ASM', 'BDM', 'BDE', 'JBDE', 'sales', 'support']);

/** Readable label for an access tag from admin_user_directory (e.g. "BDE", "hr:manager", "pending:BDM"). */
export function accessLabel(tag: string): string {
  if (tag === 'admin') return 'Admin';
  if (tag.startsWith('pending:')) return `Sales CRM · ${tag.slice(8)} (waiting for verification)`;
  if (crmTags.has(tag)) return tag === 'support' ? 'Sales CRM · Support' : `Sales CRM · ${tag}`;
  const [dep, level] = tag.split(':');
  if (dep && deptNames[dep]) return `${deptNames[dep]}${level ? ` · ${levelNames[level] ?? level}` : ''}`;
  return tag;
}

export const accessFilters = [
  { key: '', label: 'All accounts' }, { key: 'admin', label: 'Admin' }, { key: 'sales', label: 'Sales CRM (Employee CRM)' },
  { key: 'pending', label: 'Waiting for verification' }, { key: 'hr', label: 'HR' }, { key: 'support', label: 'Support' },
  { key: 'accounts', label: 'Accounts' }, { key: 'finance', label: 'Finance' }, { key: 'research', label: 'Lead Research' }, { key: 'marketing', label: 'Marketing' },
  { key: 'none', label: 'No access yet' },
] as const;

/** Does an account with these access tags match the Users & access filter? */
export function accessMatches(tags: string[], filter: string): boolean {
  if (!filter) return true;
  if (filter === 'none') return tags.length === 0;
  if (filter === 'sales') return tags.some(t => crmTags.has(t) && t !== 'support');
  if (filter === 'pending') return tags.some(t => t.startsWith('pending:'));
  if (filter === 'admin') return tags.includes('admin');
  if (filter === 'support') return tags.some(t => t === 'support' || t.startsWith('support:'));
  return tags.some(t => t.startsWith(`${filter}:`));
}
