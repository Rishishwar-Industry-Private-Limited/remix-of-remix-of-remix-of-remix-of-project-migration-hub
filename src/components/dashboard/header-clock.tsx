import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';

type HeaderClockProps = { className?: string; staffTime?: { open: number; active: number; setup: boolean } | undefined };

const dateFormatter = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const timeFormatter = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** India date + time in the dashboard top bar, plus today's open / active dashboard time for staff. */
export function HeaderClock({ className = '', staffTime }: HeaderClockProps) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { setNow(new Date()); const t = window.setInterval(() => setNow(new Date()), 30_000); return () => window.clearInterval(t); }, []);
  if (!now) return null;
  const note = staffTime
    ? 'Dashboard time is recorded for daily work reports. No screen, input content or page contents are recorded.' + (staffTime.setup ? ' Time reports need database setup.' : '')
    : 'India Standard Time';
  return <div className={`flex-wrap items-center gap-x-3 gap-y-0.5 text-xs leading-tight tabular-nums text-muted-foreground ${className}`} title={note}>
    <span className="inline-flex items-center gap-1 whitespace-nowrap"><Clock className="size-3.5 shrink-0" aria-hidden="true" /><time dateTime={now.toISOString()}>{dateFormatter.format(now)} · {timeFormatter.format(now)}</time></span>
    {staffTime && <span className="whitespace-nowrap">Today: {Math.floor(staffTime.open / 3600)}h {Math.floor(staffTime.open / 60) % 60}m open · {Math.floor(staffTime.active / 60)}m active</span>}
  </div>;
}
