// "Customize dashboard": which Overview cards a person shows, in their order (saved per person in crm_dashboard_layouts).
export const DASH_WIDGETS = [
  { key: 'team-revenue', label: 'Today Team Revenue', small: true },
  { key: 'revenue', label: 'Revenue', small: true },
  { key: 'highlights', label: 'My Team Highlights', small: true },
  { key: 'salary-target', label: 'My salary target' },
  { key: 'kpis', label: 'Sales overview cards' },
  { key: 'targets', label: 'Target performance' },
  { key: 'custom-dates', label: 'Custom dates' },
  { key: 'support', label: 'Support summary' },
  { key: 'volunteers', label: 'Volunteers' },
  { key: 'forms', label: 'Website forms' },
  { key: 'charts', label: 'Charts' },
  { key: 'leaderboard', label: 'Leaderboards' },
  { key: 'pipeline', label: 'Pipeline stages' },
  { key: 'quick-actions', label: 'Quick action buttons' },
  { key: 'tasks-activity', label: 'Upcoming tasks & recent activity' },
] as const;
export type DashWidgetKey = (typeof DASH_WIDGETS)[number]['key'];
const KEYS = new Set<string>(DASH_WIDGETS.map(w => w.key));

/** Cards a role can use (the same rules the Overview applies). */
export function widgetsForRole(role: string, canSeeDailySummary: boolean): DashWidgetKey[] {
  return DASH_WIDGETS.map(w => w.key).filter(k =>
    !(k === 'team-revenue' && !canSeeDailySummary) &&
    !(k === 'salary-target' && (role === 'admin' || role === 'support')) &&
    !(['leaderboard', 'pipeline'].includes(k) && role === 'support'));
}

/** First-time layout: the top of the Overview. */
export const DEFAULT_WIDGETS: DashWidgetKey[] = ['team-revenue', 'revenue', 'highlights', 'kpis', 'targets', 'tasks-activity'];

/** Saved list → clean list: unknown or not-allowed cards dropped, duplicates removed; nothing saved yet → default. */
export function normalizeWidgets(saved: readonly string[] | null | undefined, allowed: readonly DashWidgetKey[]): DashWidgetKey[] {
  const ok = new Set<string>(allowed);
  const src = saved ?? DEFAULT_WIDGETS;
  return [...new Set(src)].filter((k): k is DashWidgetKey => KEYS.has(k) && ok.has(k));
}

export function toggleWidget(list: readonly DashWidgetKey[], key: DashWidgetKey): DashWidgetKey[] {
  return list.includes(key) ? list.filter(k => k !== key) : [...list, key];
}

export function moveWidget(list: readonly DashWidgetKey[], key: DashWidgetKey, dir: -1 | 1): DashWidgetKey[] {
  const i = list.indexOf(key), j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return [...list];
  const out = [...list]; [out[i], out[j]] = [out[j]!, out[i]!]; return out;
}

/** Consecutive small cards share one row (up to 3); others take a full row. */
export function layoutRows(list: readonly DashWidgetKey[]): DashWidgetKey[][] {
  const small = new Set<string>(DASH_WIDGETS.filter(w => 'small' in w && w.small).map(w => w.key));
  const rows: DashWidgetKey[][] = [];
  for (const k of list) {
    const last = rows[rows.length - 1];
    if (small.has(k) && last && last.length < 3 && last.every(x => small.has(x))) last.push(k); else rows.push([k]);
  }
  return rows;
}

/** Opens instead of Overview only when the person switched it on and no other page was asked for. */
export const opensCustomOnLogin = (openOnLogin: boolean | undefined, requestedView: string, hash: string) => !!openOnLogin && requestedView === 'overview' && !hash;
