/** Every private dashboard on the site, in the order they are offered after sign-in. Access is decided by the database (`my_dashboards`). */
export const dashboardKeys = ['admin', 'crm', 'staff', 'my-volunteers', 'hr', 'support', 'finance', 'research', 'ventures', 'manpower', 'marketing', 'work', 'volunteer', 'portal', 'mentor', 'investor', 'institute', 'candidate', 'my-investors', 'my-mentors', 'my-startups', 'my-jury'] as const;
export type DashboardKey = (typeof dashboardKeys)[number];
export type DashboardPath = '/admin' | '/crm' | '/staff' | '/my-volunteers' | '/hr' | '/support-desk' | '/finance' | '/research' | '/ventures' | '/manpower' | '/marketing' | '/work' | '/volunteer' | '/client-portal' | '/mentor' | '/investor' | '/institute-portal' | '/candidate-portal' | '/my-investors' | '/my-mentors' | '/my-startups' | '/my-jury';

export const dashboards: Record<DashboardKey, { path: DashboardPath; label: string; description: string }> = {
  admin: { path: '/admin', label: 'Administration panel', description: 'Website, people, fees, departments, integrations and setup.' },
  crm: { path: '/crm', label: 'Employee CRM', description: 'Leads, customers, follow-ups, targets and My Work.' },
  staff: { path: '/staff', label: 'BDE / BDM referrals', description: 'Students referred through your code and their checks.' },
  'my-volunteers': { path: '/my-volunteers', label: 'My Volunteers', description: 'Volunteers you created, their referrals, payouts and requests.' },
  hr: { path: '/hr', label: 'HR dashboard', description: 'Leave, attendance, documents, resignations and employees.' },
  support: { path: '/support-desk', label: 'Support desk', description: 'Technical and support tickets from employees and volunteers.' },
  finance: { path: '/finance', label: 'Accounts & Finance', description: 'Payments, withdrawals, bank reconciliation, budgets and reports.' },
  research: { path: '/research', label: 'Lead Research', description: 'Lead requests from every department, lead bank and delivery.' },
  ventures: { path: '/ventures', label: 'Startups & Funding desk', description: 'Startups, businesses, funding stages and jury rounds.' },
  manpower: { path: '/manpower', label: 'Manpower services desk', description: 'Manpower clients, requirements, candidates, placements, timesheets, invoices and delays.' },
  marketing: { path: '/marketing', label: 'Marketing Department', description: 'Content calendar, post approvals, competitor watch, branded posters, campaigns and reviews.' },
  work: { path: '/work', label: 'My Work', description: 'Your leave, attendance, requests and meetings.' },
  volunteer: { path: '/volunteer', label: 'Volunteer dashboard', description: 'Your referrals, earnings, withdrawals and requests.' },
  portal: { path: '/client-portal', label: 'Client portal', description: 'Your company, funding progress, documents, services and support.' },
  mentor: { path: '/mentor', label: 'Mentor dashboard', description: 'Your startups, mentorship requests, sessions, startup access, earnings and RM.' },
  investor: { path: '/investor', label: 'Investor dashboard', description: 'Startup opportunities, due diligence, blind bids, deal progress and your portfolio.' },
  candidate: { path: '/candidate-portal', label: 'Candidate portal', description: 'Your job applications, interviews, assessments, messages and offer.' },
  'my-investors': { path: '/my-investors', label: 'My Investors', description: 'All investors, verification, RM assignment, deals and policies.' },
  'my-mentors': { path: '/my-mentors', label: 'My Mentors', description: 'All mentors, approval, RM assignment, monitoring and commission.' },
  'my-startups': { path: '/my-startups', label: 'My Startups & Business', description: 'All startups and business clients.' },
  'my-jury': { path: '/my-jury', label: 'My Jury', description: 'All jury members, valuation and jury tagging.' },
  institute: { path: '/institute-portal', label: 'Institute portal', description: 'Upload candidates in bulk and track their first 90 days after joining.' },
};

/** Paths that use the dashboard frame (no public header/footer). */
export const workspacePaths = ['/login', '/crm/sales', ...dashboardKeys.map(k => dashboards[k].path)] as readonly string[];

/** Keeps only known dashboards, once each, in the standard order. */
export function parseDashboards(value: unknown): DashboardKey[] {
  const list = Array.isArray(value) ? value : [];
  return dashboardKeys.filter(k => list.includes(k));
}

/** Every staff dashboard. Admin can open all of them, so nothing in the company is hidden from Admin. */
export const adminDashboardKeys: DashboardKey[] = ['admin', 'crm', 'staff', 'my-volunteers', 'hr', 'support', 'finance', 'research', 'ventures', 'manpower', 'marketing', 'work'];
/** Admin can open every dashboard, including the investor, startup, mentor, volunteer, candidate and institute portals. */
export const adminHiddenPortals: DashboardKey[] = ['portal', 'institute', 'candidate', 'mentor', 'investor', 'volunteer', 'my-investors', 'my-mentors', 'my-startups', 'my-jury'];
/** Admin-only control dashboards; never offered to anyone else. */
export const adminOnlyKeys: DashboardKey[] = ['my-investors', 'my-mentors', 'my-startups', 'my-jury'];
export function withAdminAccess(list: DashboardKey[]): DashboardKey[] {
  if (!list.includes('admin')) return list.filter(k => !adminOnlyKeys.includes(k));
  // Admin controls candidates, institutes and clients from inside Admin, so those self-service portals are not offered.
  return dashboardKeys.filter(k => !adminHiddenPortals.includes(k));
}

export type LoginRoute = { kind: 'none' } | { kind: 'go'; to: DashboardPath } | { kind: 'choose'; options: DashboardKey[] };

/**
 * One dashboard opens straight away; several are offered as a choice; none means access has not been given yet.
 * BDE/BDM and other CRM employees go straight to the CRM, which already holds My Work and their referrals;
 * their other dashboards stay one click away in the switcher.
 */
export function routeAfterLogin(list: DashboardKey[]): LoginRoute {
  if (list.length === 0) return { kind: 'none' };
  if (list.includes('crm') && !list.includes('admin')) return { kind: 'go', to: '/crm' };
  const only = list[0];
  if (list.length === 1 && only) return { kind: 'go', to: dashboards[only].path };
  return { kind: 'choose', options: list.filter(k => k !== 'volunteer' && !adminOnlyKeys.includes(k)) };
}

/** Which dashboard a page path belongs to (used to mark the current one in the switcher). */
export function dashboardForPath(pathname: string): DashboardKey | null {
  const clean = pathname.replace(/\/$/, '');
  return dashboardKeys.find(k => dashboards[k].path === clean) ?? null;
}
