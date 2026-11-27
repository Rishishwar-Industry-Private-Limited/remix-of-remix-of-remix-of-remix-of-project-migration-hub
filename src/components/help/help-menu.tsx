import { BookOpen, CircleHelp, ClipboardPlus, Sparkles, TicketPlus } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import type { DashboardKey } from '@/lib/dashboards';

const outside: readonly DashboardKey[] = ['volunteer', 'portal', 'candidate', 'institute'];

/** Top-bar Help button in every dashboard: replay the tour or open this dashboard's own Help centre (in place, nothing public). */
export function HelpMenu({ dash, onTour, onHelp }: { dash: DashboardKey | null; onTour: () => void; onHelp: (article?: string) => void }) {
  const ticket = dash === 'volunteer' ? 'volunteer-ticket' : dash === 'portal' ? 'client-ticket' : 'raise-ticket';
  const employee = dash !== null && !outside.includes(dash);
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <button type="button" data-tour="help" aria-label="Help" title="Help" className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs font-semibold text-foreground hover:bg-muted">
        <CircleHelp className="size-4" aria-hidden="true" /><span className="hidden sm:inline">Help</span>
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-64">
      <DropdownMenuLabel className="text-xs text-muted-foreground">Help & guide</DropdownMenuLabel>
      {dash && <DropdownMenuItem onSelect={onTour}><Sparkles className="size-4" />Start the guided tour</DropdownMenuItem>}
      <DropdownMenuItem onSelect={() => onHelp()}><BookOpen className="size-4" />Open the Help centre</DropdownMenuItem>
      <DropdownMenuSeparator />
      {(employee || dash === 'volunteer' || dash === 'portal') && <DropdownMenuItem onSelect={() => onHelp(ticket)}><TicketPlus className="size-4" />How to raise a ticket</DropdownMenuItem>}
      {employee && <DropdownMenuItem onSelect={() => onHelp('new-request')}><ClipboardPlus className="size-4" />Leave, expense & other requests</DropdownMenuItem>}
    </DropdownMenuContent>
  </DropdownMenu>;
}
