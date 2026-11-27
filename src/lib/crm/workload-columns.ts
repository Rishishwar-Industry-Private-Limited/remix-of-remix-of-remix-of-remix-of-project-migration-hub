/** Columns of the "Distribute / reassign leads" list, which ones show by default, and the saved per-device choice. */
export const workloadColumns = [
  { key: 'applicant', label: 'Applicant', locked: true },
  { key: 'phone', label: 'Contact number' },
  { key: 'coordinator', label: 'Coordinator' },
  { key: 'coordinatorPhone', label: 'Coordinator number' },
  { key: 'email', label: 'Email' },
  { key: 'code', label: 'Applicant code' },
  { key: 'programme', label: 'Programme / lead' },
  { key: 'amount', label: 'Amount' },
  { key: 'stage', label: 'Stage' },
  { key: 'source', label: 'Source' },
  { key: 'referralCode', label: 'Referral code' },
  { key: 'created', label: 'Lead date' },
  { key: 'followUp', label: 'Next follow-up' },
  { key: 'owner', label: 'Assigned to' },
] as const;

export type WorkloadColumn = typeof workloadColumns[number]['key'];
export const defaultWorkloadColumns: WorkloadColumn[] = ['applicant', 'phone', 'coordinator', 'programme', 'amount', 'owner'];
const known = new Set<string>(workloadColumns.map(c => c.key));

/** Reads a saved choice; unknown or broken values fall back to the defaults, and the applicant column is always kept. */
export function parseWorkloadColumns(saved: string | null | undefined): WorkloadColumn[] {
  if (!saved) return defaultWorkloadColumns;
  try {
    const list = JSON.parse(saved);
    if (!Array.isArray(list)) return defaultWorkloadColumns;
    const keys = list.filter((k): k is WorkloadColumn => typeof k === 'string' && known.has(k));
    return orderColumns(['applicant', ...keys]);
  } catch { return defaultWorkloadColumns; }
}

/** Turns a column on or off (the applicant column cannot be removed) and keeps the standard order. */
export function toggleWorkloadColumn(current: WorkloadColumn[], key: WorkloadColumn): WorkloadColumn[] {
  if (key === 'applicant') return current;
  return orderColumns(current.includes(key) ? current.filter(k => k !== key) : [...current, key]);
}

function orderColumns(keys: WorkloadColumn[]): WorkloadColumn[] {
  const set = new Set(keys);
  return workloadColumns.map(c => c.key).filter(k => set.has(k));
}

export type LeadCoordinator = { name: string; phone: string };

/** Coordinator saved inside an education form ({ name, mobile, ... }); null when the applicant gave none. */
export function coordinatorFromForm(value: unknown): LeadCoordinator | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as { name?: unknown; mobile?: unknown; whatsapp?: unknown };
  const name = typeof v.name === 'string' ? v.name.trim() : '';
  const phone = typeof v.mobile === 'string' ? v.mobile.trim() : typeof v.whatsapp === 'string' ? v.whatsapp.trim() : '';
  return name ? { name, phone } : null;
}
