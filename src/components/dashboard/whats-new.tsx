import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Sparkles } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { DashboardKey } from '@/lib/dashboards';
import { APP_UPDATES, activeUpdates, newItemKeys, unseenUpdates, type AppUpdate } from '@/lib/whats-new';

const istToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const readSet = (k: string) => { try { return new Set<string>(JSON.parse(window.localStorage.getItem(k) ?? '[]') as string[]); } catch { return new Set<string>(); } };
const writeSet = (k: string, s: Set<string>) => window.localStorage.setItem(k, JSON.stringify([...s].slice(-300)));

export type WhatsNew = ReturnType<typeof useWhatsNew>;

/** Seen updates and opened "New" menu items, remembered per person on this device. */
export function useWhatsNew(dash: DashboardKey | null, uid: string | null | undefined) {
  const [seen, setSeen] = useState<Set<string> | null>(null); const [opened, setOpened] = useState<Set<string>>(new Set());
  const [today, setToday] = useState('');
  const seenKey = `riloyd-updates-seen:${uid ?? 'anon'}`, openedKey = `riloyd-new-opened:${uid ?? 'anon'}`;
  useEffect(() => { if (!uid) return; setToday(istToday()); setSeen(readSet(seenKey)); setOpened(readSet(openedKey)); }, [uid, seenKey, openedKey]);
  const active = useMemo(() => today ? activeUpdates(APP_UPDATES, dash, today) : [], [dash, today]);
  const unseen = useMemo(() => seen && today ? unseenUpdates(APP_UPDATES, dash, seen, today) : [], [dash, seen, today]);
  const newKeys = useMemo(() => today && seen ? newItemKeys(APP_UPDATES, dash, opened, today) : new Set<string>(), [dash, opened, today, seen]);
  const markSeen = useCallback(() => { if (!seen || !unseen.length) return; const next = new Set(seen); unseen.forEach(u => next.add(u.id)); writeSet(seenKey, next); setSeen(next); }, [seen, unseen, seenKey]);
  const openItem = useCallback((key: string) => {
    if (!newKeys.has(key)) return;
    const next = new Set(opened); active.forEach(u => { if (u.items.includes(key)) next.add(`${u.id}:${key}`); }); writeSet(openedKey, next); setOpened(next);
  }, [active, newKeys, opened, openedKey]);
  return { active, unseen, newKeys, markSeen, openItem, ready: seen !== null };
}

/** Small "New" tag shown on updated menu items and updates. */
export const NewTag = ({ className = '' }: { className?: string }) => <span className={`dash-new-tag ${className}`}>New</span>;

/** Top-bar button: list of recent updates (unseen ones tagged New) + one alert per new update when the dashboard opens. */
export function WhatsNewButton({ news, onSelect }: { news: WhatsNew; onSelect: (key: string) => void }) {
  const [open, setOpen] = useState(false);
  const [unseenAtOpen, setUnseenAtOpen] = useState<Set<string>>(new Set());
  const { unseen, ready } = news;
  useEffect(() => {
    if (!ready || !unseen.length) return;
    const shownKey = 'riloyd-updates-alerted'; const shown = new Set((window.sessionStorage.getItem(shownKey) ?? '').split(',').filter(Boolean));
    const fresh = unseen.filter(u => !shown.has(u.id)); if (!fresh.length) return;
    fresh.forEach(u => shown.add(u.id)); window.sessionStorage.setItem(shownKey, [...shown].join(','));
    const first = fresh[0]!;
    toast.info(fresh.length === 1 ? `New update: ${first.title}` : `${fresh.length} new updates in this dashboard`, { description: fresh.length === 1 ? first.body : fresh.map(u => u.title).join(' · '), duration: 12_000, action: { label: 'See what\'s new', onClick: () => setOpen(true) } });
  }, [ready, unseen]);
  const onOpenChange = (o: boolean) => { if (o) { setUnseenAtOpen(new Set(unseen.map(u => u.id))); news.markSeen(); } setOpen(o); };
  const go = (u: AppUpdate) => { const k = u.items[0]; if (k) { onSelect(k); news.openItem(k); } setOpen(false); };
  if (!news.active.length) return null;
  return <Popover open={open} onOpenChange={onOpenChange}>
    <PopoverTrigger asChild><button type="button" aria-label={`What's new${unseen.length ? `, ${unseen.length} new` : ''}`} title="What's new" className="relative inline-flex size-9 items-center justify-center rounded-md border border-border text-foreground hover:bg-muted">
      <Sparkles className={`size-4 ${unseen.length ? 'text-primary' : ''}`} />{unseen.length > 0 && <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] font-bold leading-4 text-primary-foreground">{unseen.length > 9 ? '9+' : unseen.length}</span>}
    </button></PopoverTrigger>
    <PopoverContent align="end" className="dash-shell w-[min(92vw,380px)] p-0">
      <p className="border-b border-border px-4 py-3 text-sm font-semibold">What's new</p>
      <ul className="max-h-[60vh] overflow-y-auto">{news.active.map(u => { const isNew = unseenAtOpen.has(u.id); return <li key={u.id}>
        <button type="button" onClick={() => go(u)} className={`flex w-full flex-col gap-0.5 px-4 py-3 text-left hover:bg-muted ${isNew ? 'dash-new-row' : ''}`}>
          <span className="flex items-center gap-2 text-sm font-medium">{u.title}{isNew && <NewTag />}</span>
          <span className="text-xs text-muted-foreground">{u.body}</span>
          <span className="text-[11px] text-muted-foreground">{new Date(`${u.date}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}{u.items.length ? ' · tap to open' : ''}</span>
        </button></li>; })}</ul>
    </PopoverContent>
  </Popover>;
}
