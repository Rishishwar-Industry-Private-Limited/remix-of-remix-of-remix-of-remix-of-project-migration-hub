import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { CheckCheck } from 'lucide-react';
import { countNewRecords, emptyNewRecordState, isNewRecord, openRecord, parseNewRecordState, pruneNewRecordState, seeAllRecords, type NewRecordState } from '@/lib/new-records';

/** Signed-in person for "New" record tags (set by the dashboard shell). */
const NewRecordsUser = createContext<string | null>(null);
export const NewRecordsProvider = ({ uid, children }: { uid: string | null | undefined; children: ReactNode }) => <NewRecordsUser.Provider value={uid ?? null}>{children}</NewRecordsUser.Provider>;

const EVENT = 'riloyd-new-records';
const storeKey = (uid: string, list: string) => `riloyd-new-records:${uid}:${list}`;

export type NewRecords = ReturnType<typeof useNewRecords>;

/** "New" tags for one list. Nothing is tagged until the page has loaded in the browser and the signed-in person is known. */
export function useNewRecords(list: string) {
  const uid = useContext(NewRecordsUser);
  const key = uid ? storeKey(uid, list) : '';
  const [state, setState] = useState<NewRecordState | null>(null);
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!key) { setState(null); return; }
    const read = () => { setNow(Date.now()); setState(pruneNewRecordState(parseNewRecordState(window.localStorage.getItem(key)), Date.now())); };
    read();
    const onChange = (e: Event) => { if ((e as CustomEvent<string>).detail === key) read(); };
    const tick = window.setInterval(() => setNow(Date.now()), 60_000);
    window.addEventListener(EVENT, onChange);
    return () => { window.removeEventListener(EVENT, onChange); window.clearInterval(tick); };
  }, [key]);
  const save = useCallback((next: NewRecordState) => {
    if (!key) return;
    window.localStorage.setItem(key, JSON.stringify(next)); setState(next);
    window.dispatchEvent(new CustomEvent(EVENT, { detail: key }));
  }, [key]);
  const isNew = useCallback((id: string, createdAt: string | null | undefined) => !!state && isNewRecord(id, createdAt, state, now), [state, now]);
  const open = useCallback((id: string | null | undefined) => { if (state && id && !(id in state.opened)) save(openRecord(state, id, Date.now())); }, [state, save]);
  const seeAll = useCallback(() => save(seeAllRecords(state ?? emptyNewRecordState(), Date.now())), [state, save]);
  const count = useCallback((rows: { id: string; createdAt: string | null | undefined }[]) => state ? countNewRecords(rows, state, now) : 0, [state, now]);
  return useMemo(() => ({ isNew, open, seeAll, count }), [isNew, open, seeAll, count]);
}

/** "New" tag for a row. The word is drawn by CSS, so table downloads do not include it. */
export const NewRecordTag = ({ className = '' }: { className?: string }) => <span role="img" aria-label="New" data-label="New" className={`dash-new-tag dash-new-tag-css ${className}`} />;

/** "3 new · Mark all as seen" line above a list. Hidden when nothing is new. */
export function NewRecordsBar({ count, onSeeAll, what = 'records' }: { count: number; onSeeAll: () => void; what?: string }) {
  if (!count) return null;
  return <div role="status" className="dash-new-row mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md px-3 py-2 text-sm">
    <span className="flex items-center gap-2"><NewRecordTag /><b>{count}</b> new {what} since you last looked</span>
    <button type="button" onClick={onSeeAll} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"><CheckCheck className="size-3.5" />Mark all as seen</button>
  </div>;
}
