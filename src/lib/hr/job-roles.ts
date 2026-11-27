/** Job role ladders, mirrored by public.job_role_rank / job_role_apply in the database. */
export const salesLadder = ['JBDE', 'BDE', 'BDM', 'ASM', 'SM', 'SSM'] as const;
export const departmentLadder = ['executive', 'manager', 'senior_manager'] as const;
export type RoleTrack = 'sales' | 'department';

export const departmentRoleLabels: Record<string, string> = { executive: 'Executive', manager: 'Manager', senior_manager: 'Senior Manager' };
export const departmentNames: Record<string, string> = { hr: 'HR', support: 'Support', accounts: 'Accounts', finance: 'Finance', research: 'Lead Research', marketing: 'Marketing' };

export function roleLabel(track: RoleTrack, role: string) {
  return track === 'sales' ? role : departmentRoleLabels[role] ?? role;
}

function ladder(track: RoleTrack): readonly string[] { return track === 'sales' ? salesLadder : departmentLadder; }

export function roleRank(track: RoleTrack, role: string) {
  const i = ladder(track).indexOf(role);
  return i < 0 ? null : i + 1;
}

/** 'promotion' when the new role is higher, 'demotion' when lower, null when the same or invalid. */
export function changeDirection(track: RoleTrack, from: string, to: string): 'promotion' | 'demotion' | null {
  const a = roleRank(track, from), b = roleRank(track, to);
  if (a == null || b == null || a === b) return null;
  return b > a ? 'promotion' : 'demotion';
}

/** Every other role on the ladder, labelled as a promotion or demotion. */
export function roleOptions(track: RoleTrack, current: string) {
  return ladder(track).filter(r => r !== current).map(r => ({ role: r, label: roleLabel(track, r), direction: changeDirection(track, current, r)! }));
}

/** Sales: who a person in this role reports to (SSM reports to Admin, so none). */
export function managerRoleFor(role: string) {
  const i = salesLadder.indexOf(role as typeof salesLadder[number]);
  return i < 0 || i === salesLadder.length - 1 ? null : salesLadder[i + 1]!;
}

/** Admin changes apply at once; HR changes wait for Admin approval. */
export function needsAdminApproval(isAdmin: boolean) { return !isAdmin; }
