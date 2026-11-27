// "What's new" in the dashboards: every app update is listed here once. People get an alert for updates they
// have not seen yet, and the menu items an update touches carry a "New" tag until opened or until it is old.
import type { DashboardKey } from './dashboards';

export type AppUpdate = {
  id: string;
  date: string; // YYYY-MM-DD (India date the update went live)
  title: string;
  body: string;
  /** Dashboards that show it; '*' = every dashboard. */
  dashboards: (DashboardKey | '*')[];
  /** Menu item keys that get the "New" tag. */
  items: string[];
};

/** How long an update stays "New". */
export const NEW_FOR_DAYS = 14;

export const APP_UPDATES: AppUpdate[] = [
  { id: '2026-11-26-riloyd-special', date: '2026-11-26', dashboards: ['*'], items: [],
    title: 'New designs and background pictures', body: 'Theme settings now has Riloyd Special (with its own Dark, Light and Eye comfort look), Liquidmorphism and refreshed Spatial, Maximalism, Clay, Glass and Liquid cards. Pick a background picture or upload your own under "Background picture".' },
  { id: '2026-11-26-team-ai', date: '2026-11-26', dashboards: ['crm', 'admin'], items: ['team-ai', 'team-followups', 'team-compare'],
    title: 'Ask AI about your team', body: 'Sales managers: open "Ask AI about my team" and ask anything about this month (who is behind target, overdue follow-ups, conversion). AI answers with the key numbers and next actions. Also new: Team follow-up reminders and a Team performance leaderboard you can rank by revenue, deals or target %.' },
  { id: '2026-11-26-mentor-hours', date: '2026-11-26', dashboards: ['my-mentors', 'admin'], items: [],
    title: 'Mentor hours and reply time', body: 'My Mentors → Analytics now shows hours given and average reply time for each mentor.' },
  { id: '2026-11-26-slack', date: '2026-11-26', dashboards: ['admin'], items: [],
    title: 'Slack in Integrations', body: 'Admin → Integrations has Slack: paste the bot key and channel, then press Test connection.' },
  { id: '2026-11-24-customize-dashboard', date: '2026-11-24', dashboards: ['crm'], items: ['my-dashboard'],
    title: 'Customize dashboard', body: 'Sales → Customize dashboard: pick the cards you want, put them in your order and, if you like, open it instead of Overview every time you log in.' },
  { id: '2026-11-24-gen-style', date: '2026-11-24', dashboards: ['*'], items: [],
    title: 'New Gen design', body: 'Pick "Gen" in the design styles: 3D raised cards that tilt and lift when you point at them, with an aqua glow.' },
  { id: '2026-11-24-claim-window', date: '2026-11-24', dashboards: ['crm'], items: ['claims'],
    title: 'Claim leads within 7 days', body: 'Unassigned leads can be claimed for 7 days (the claim list shows days left). After that they go to Admin as Website leads. Only Our Services enquiries are shared automatically now.' },
  { id: '2026-11-24-my-contacts', date: '2026-11-24', dashboards: ['crm'], items: ['my-contacts'],
    title: 'My contacts', body: 'Sales → My contacts: keep your own contact book, make and remove your own categories (Hot prospect, Follow up…), and see the contacts of your leads in the same list with Call and WhatsApp buttons. Only you see your own contacts.' },
  { id: '2026-11-24-social-media', date: '2026-11-24', dashboards: ['marketing', 'admin'], items: ['m-posts', 'm-inbox', 'm-accounts', 'm-analytics'],
    title: 'Social media on autopilot', body: 'New post → "AI caption & hashtags" writes hooks, captions per platform and hashtags. Approved posts go out by themselves at the go-live time on connected Facebook, Instagram and LinkedIn (Brand accounts → Connect). New comments and messages arrive in the Social inbox and replies go back from there; likes, reach and followers are in Social numbers.' },
  { id: '2026-11-24-support-chat', date: '2026-11-24', dashboards: ['*'], items: ['support-chat', 's-chat'],
    title: 'Chat with Support', body: 'Open "Chat with Support" (chat icon at the top, or Connect in the menu) to talk live with our Support team from any dashboard. Support replies in Support desk → Live chat and sees whether you are online, typing or in the chat.' },
  { id: '2026-11-24-phone-notifications', date: '2026-11-24', dashboards: ['*'], items: [],
    title: 'Notifications on your phone', body: 'Open the bell and tap "Turn on" under Phone notifications to get new leads, urgent tickets and other alerts on this phone or laptop, even when the app is closed. Choose all alerts or urgent only.' },
  { id: '2026-11-22-volunteer-opportunities', date: '2026-11-22', dashboards: ['volunteer', 'admin'], items: ['opportunities', 'volunteer-opportunities'],
    title: 'Find volunteer opportunities with AI', body: 'Volunteers: open Find opportunities, describe your skills and free days, and AI suggests the best open opportunities with a short reason. Admin adds the opportunities (dates, place, skills) in People → Volunteer opportunities.' },
  { id: '2026-11-21-marketing-department', date: '2026-11-21', dashboards: ['marketing', 'admin'], items: ['m-calendar', 'm-approvals', 'm-posters', 'm-campaigns', 'm-reviews'],
    title: 'Marketing Department', body: 'New Marketing dashboard: monthly content calendar, posts for every platform with Marketing Manager approval, competitor watch, branded field posters, campaign ROI from verified CRM revenue, Google reviews (1–2★ open a Support ticket) and a social inbox. Admin gives Marketing access in Departments & access.' },
  { id: '2026-11-21-branded-posters', date: '2026-11-21', dashboards: ['crm', 'volunteer'], items: ['posters'],
    title: 'Branded posters', body: 'Download Marketing posters with your own name, mobile, referral code and QR printed on them, ready for WhatsApp status and groups. Leads from the QR come to you.' },
  { id: '2026-11-21-job-role-changes', date: '2026-11-21', dashboards: ['admin', 'hr'], items: ['job-roles', 'h-job-roles'],
    title: 'Promote / demote job roles', body: 'Admin and HR can now upgrade or downgrade job roles (BDE → BDM, BDM → ASM, Support executive → manager and more). HR changes wait for Admin approval; Admin changes apply at once.' },
  { id: '2026-11-21-ai-sales-owner', date: '2026-11-21', dashboards: ['support'], items: [],
    title: 'AI suggestion for the Sales owner', body: 'When forwarding an enquiry to Sales, press "Suggest best owner" to get the best-matched Sales person with a short reason. Automatic equal sharing stays the default; you may also pick a person yourself.' },
  { id: '2026-11-19-named-referral-links', date: '2026-11-19', dashboards: ['crm'], items: ['referral-links'],
    title: 'Named referral links', body: 'Create a separate referral link for each college, institute or event in My referral links. Forms through it are credited to you, and each link shows how many forms came in, how many are completed and how many are pending.' },
  { id: '2026-11-19-sales-team-requests', date: '2026-11-19', dashboards: ['crm'], items: ['team', 'recruitment'],
    title: 'Add team members and the recruitment portal', body: 'BDM, ASM, SM and SSM can add employees below them from Employees → "Add team member". They get access after Admin or HR verifies them. ASM, SM and SSM now also see the Recruitment portal.' },
  { id: '2026-11-19-workload-columns', date: '2026-11-19', dashboards: ['crm'], items: ['workload'],
    title: 'Coordinator and column choice in Distribute / reassign leads', body: 'The lead list is now a table with the applicant\'s contact number and coordinator name. Use "Columns" to add or remove columns (email, stage, follow-up date and more); your choice is remembered on this device. Search also finds leads by coordinator.' },
  { id: '2026-11-19-sales-volunteers', date: '2026-11-19', dashboards: ['crm'], items: ['volunteers'],
    title: 'Sales team can create volunteers', body: 'BDE, BDM, ASM, SM and SSM can now create their own volunteers from CRM → My volunteers (also the My Volunteers dashboard).' },
  { id: '2026-11-19-unassigned-payments', date: '2026-11-19', dashboards: ['crm'], items: ['overview', 'collections'],
    title: 'Unassigned verified payments in the company total', body: 'Admin: verified payments on leads with no employee yet now count in the company collection at once. When the lead is assigned, the payment becomes that employee\'s verified collection.' },
  { id: '2026-11-19-role-leaderboard', date: '2026-11-19', dashboards: ['crm'], items: ['overview'],
    title: 'Role-wise leaderboard', body: 'On Overview, BDMs now see every BDM (ASM every ASM, SM every SM, SSM every SSM) ranked by team collection, plus a ranking of their own team only.' },
  { id: '2026-11-19-new-records', date: '2026-11-19', dashboards: ['*'], items: ['pipeline', 'inbox', 'collections', 'support', 'payment-verification', 'f-payments', 's-payments', 's-inbox'],
    title: '"New" tag on new records', body: 'Every new lead, payment, ticket and request now pops up in the bell and carries a green "New" tag in its list until you open it.' },
  { id: '2026-11-19-whats-new', date: '2026-11-19', dashboards: ['*'], items: [],
    title: 'Update alerts', body: 'New features now show here and the changed menu items carry a "New" tag.' },
  { id: '2026-11-19-salary-on-add', date: '2026-11-19', dashboards: ['crm'], items: ['team'],
    title: 'Salary while adding an employee', body: 'Enter the monthly salary when you add a new employee. Daily salary, target and full/half-day amounts are worked out at once.' },
  { id: '2026-11-19-distribute-names', date: '2026-11-19', dashboards: ['crm'], items: ['workload'],
    title: 'Applicant names in Distribute leads', body: 'Every lead in Distribute / reassign shows the applicant name, with search by name, phone or code.' },
  { id: '2026-11-19-revenue-collection', date: '2026-11-19', dashboards: ['crm'], items: ['collections', 'targets'],
    title: 'Revenue = verified collection', body: 'Revenue meters now show total verified collection. Verified form payments are added automatically; rejected payments are hidden.' },
  { id: '2026-11-19-lead-assign-delete', date: '2026-11-19', dashboards: ['crm', 'admin'], items: ['inbox', 'pipeline', 'crm-control'],
    title: 'Assign and delete leads', body: 'Admin can give unassigned leads to anyone and delete any lead (saved in the log). Seniors can give their own leads to their juniors.' },
  { id: '2026-11-19-payment-bulk', date: '2026-11-19', dashboards: ['admin', 'finance', 'support'], items: ['payment-verification', 'f-payments', 's-payments'],
    title: 'Payment verification: bulk entry', body: 'Paste many transaction IDs at once, or tick several payments and verify them together. Admin can reject without a reason.' },
  { id: '2026-11-21-utr', date: '2026-11-21', dashboards: ['admin', 'finance', 'support', 'crm'], items: ['payment-verification', 'f-payments', 's-payments', 'collections'],
    title: 'Bank reference / UTR number', body: 'Payments now carry a UTR next to the transaction ID (at least one is required). Matching and search use both. Admin can delete verified payments too.' },
  { id: '2026-11-21-pipeline-dates', date: '2026-11-21', dashboards: ['crm'], items: ['pipeline'],
    title: 'Pipeline: date filter and clearer cards', body: 'Filter the pipeline by the date a lead was added. Each card shows the lead name, coordinator name and amount.' },
  { id: '2026-11-21-language-assistant', date: '2026-11-21', dashboards: ['admin', 'crm', 'hr', 'finance', 'support', 'work'], items: [],
    title: 'English / Hinglish and an AI assistant', body: 'Use the language button in the top bar to switch the portal to Hinglish. The round assistant button (bottom right) answers how-to questions and opens sections for you.' },
];

const dayNumber = (d: string) => Math.floor(Date.parse(`${d}T00:00:00Z`) / 864e5);

/** Updates for this dashboard that are still recent, newest first. */
export function activeUpdates(list: AppUpdate[], dash: DashboardKey | null, today: string, days = NEW_FOR_DAYS): AppUpdate[] {
  const t = dayNumber(today);
  return list
    .filter(u => (u.dashboards.includes('*') || (!!dash && u.dashboards.includes(dash))) && t - dayNumber(u.date) >= 0 && t - dayNumber(u.date) < days)
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Recent updates the person has not opened in the alert list yet. */
export function unseenUpdates(list: AppUpdate[], dash: DashboardKey | null, seen: ReadonlySet<string>, today: string): AppUpdate[] {
  return activeUpdates(list, dash, today).filter(u => !seen.has(u.id));
}

/** Menu items to tag "New": touched by a recent update and not opened since. */
export function newItemKeys(list: AppUpdate[], dash: DashboardKey | null, opened: ReadonlySet<string>, today: string): Set<string> {
  const keys = new Set<string>();
  for (const u of activeUpdates(list, dash, today)) for (const k of u.items) if (!opened.has(`${u.id}:${k}`)) keys.add(k);
  return keys;
}
