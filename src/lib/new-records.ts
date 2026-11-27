// "New" tags on records in dashboard lists (leads, payments, tickets, requests).
// A record is New for this person when it arrived recently, they have not opened it yet,
// and they have not pressed "Mark all as seen" since it arrived. Remembered per person, per list, on this device.

/** How long a record can stay "New" (hours). */
export const NEW_RECORD_HOURS = 72;
const HOUR = 3_600_000;

export type NewRecordState = {
  /** Record id → time (ms) the person opened it. */
  opened: Record<string, number>;
  /** Records that arrived at or before this time (ms) are no longer New. 0 = never pressed. */
  seenAllAt: number;
};

export const emptyNewRecordState = (): NewRecordState => ({ opened: {}, seenAllAt: 0 });

const ms = (createdAt: string | null | undefined) => (createdAt ? Date.parse(createdAt) : NaN);

/** True when the record should carry the "New" tag. */
export function isNewRecord(id: string, createdAt: string | null | undefined, state: NewRecordState, now: number, hours = NEW_RECORD_HOURS): boolean {
  const t = ms(createdAt);
  if (!id || Number.isNaN(t)) return false;
  if (now - t >= hours * HOUR) return false;
  if (t <= state.seenAllAt) return false;
  return !(id in state.opened);
}

/** How many of the rows are New. */
export function countNewRecords(rows: { id: string; createdAt: string | null | undefined }[], state: NewRecordState, now: number, hours = NEW_RECORD_HOURS): number {
  return rows.reduce((n, r) => n + (isNewRecord(r.id, r.createdAt, state, now, hours) ? 1 : 0), 0);
}

/** The person opened one record: it loses its tag. */
export function openRecord(state: NewRecordState, id: string, now: number): NewRecordState {
  if (!id || id in state.opened) return state;
  return { ...state, opened: { ...state.opened, [id]: now } };
}

/** "Mark all as seen": every record that has arrived so far loses its tag. */
export function seeAllRecords(state: NewRecordState, now: number): NewRecordState {
  return { opened: {}, seenAllAt: Math.max(state.seenAllAt, now) };
}

/** Drops remembered opens older than the New window, so storage stays small. */
export function pruneNewRecordState(state: NewRecordState, now: number, hours = NEW_RECORD_HOURS): NewRecordState {
  const opened: Record<string, number> = {};
  for (const [id, at] of Object.entries(state.opened)) if (now - at < hours * HOUR) opened[id] = at;
  return { opened, seenAllAt: state.seenAllAt };
}

/** Reads a stored state safely (bad or old data → empty). */
export function parseNewRecordState(raw: string | null | undefined): NewRecordState {
  try {
    const v = JSON.parse(raw ?? '') as Partial<NewRecordState>;
    const opened: Record<string, number> = {};
    if (v && typeof v.opened === 'object' && v.opened) for (const [k, t] of Object.entries(v.opened)) if (typeof t === 'number') opened[k] = t;
    return { opened, seenAllAt: typeof v?.seenAllAt === 'number' ? v.seenAllAt : 0 };
  } catch { return emptyNewRecordState(); }
}
