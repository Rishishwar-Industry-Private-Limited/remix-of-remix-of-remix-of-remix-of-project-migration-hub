import { useEffect, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Search } from 'lucide-react';
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { dashboards, type DashboardKey } from '@/lib/dashboards';
import type { ShellGroup } from './shell';

/** Desktop search (Ctrl/⌘ + K): jump to any section of this dashboard or open another dashboard you have. */
export function DashboardSearch({ groups, onSelect, mine, here }: { groups: ShellGroup[]; onSelect: (key: string) => void; mine: DashboardKey[]; here: DashboardKey | null }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(o => !o); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const go = (fn: () => void) => { setOpen(false); fn(); };
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-label="Search this dashboard" className="hidden h-9 min-w-48 items-center gap-2 rounded-md border border-border bg-background px-3 text-sm text-muted-foreground hover:bg-muted xl:inline-flex">
      <Search className="size-4" />Search menu…<kbd className="ml-auto rounded border border-border px-1.5 text-[10px] font-semibold">Ctrl K</kbd>
    </button>
    <button type="button" onClick={() => setOpen(true)} aria-label="Search" className="rounded-md p-2 text-muted-foreground hover:bg-muted xl:hidden"><Search className="size-5" /></button>
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="Type a section or dashboard name…" />
      <CommandList>
        <CommandEmpty>Nothing found.</CommandEmpty>
        {groups.map((g, gi) => g.items.length > 0 && <CommandGroup key={gi} heading={g.title ?? 'This dashboard'}>
          {g.items.map(i => { const Icon = i.icon; return <CommandItem key={i.key} value={`${g.title ?? ''} ${i.label}`} onSelect={() => go(() => { onSelect(i.key); window.scrollTo({ top: 0 }); })}><Icon className="size-4" />{i.label}</CommandItem>; })}
        </CommandGroup>)}
        {mine.filter(k => k !== here).length > 0 && <CommandGroup heading="Other dashboards">
          {mine.filter(k => k !== here).map(k => <CommandItem key={k} value={`dashboard ${dashboards[k].label}`} onSelect={() => go(() => void navigate({ to: dashboards[k].path }))}>{dashboards[k].label}</CommandItem>)}
        </CommandGroup>}
      </CommandList>
    </CommandDialog>
  </>;
}
