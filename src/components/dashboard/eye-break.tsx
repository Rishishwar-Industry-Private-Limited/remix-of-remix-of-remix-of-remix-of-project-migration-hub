import { useEffect, useRef, useState } from 'react';
import { Button } from '../ui/button';
import { canEndEyeBreak, eyeBreakDue, eyeBreakSecondsLeft, pickTip } from '@/lib/care/eye-break';

/** Every 5 minutes of dashboard screen time: a fun eye-break pop-up the employee closes after at least 3 seconds. */
export function EyeBreak() {
  const [shownAt, setShownAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const visibleMs = useRef(0); const last = useRef(Date.now()); const tip = useRef(0);
  useEffect(() => {
    const t = window.setInterval(() => {
      const n = Date.now(); const step = n - last.current; last.current = n;
      setNow(n);
      if (document.visibilityState !== 'visible') return;
      setShownAt(cur => {
        if (cur !== null) return cur;
        visibleMs.current += Math.min(step, 5_000);
        if (eyeBreakDue(visibleMs.current)) { visibleMs.current = 0; tip.current += 1; return n; }
        return null;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, []);
  if (shownAt === null) return null;
  const left = eyeBreakSecondsLeft(shownAt, now); const ok = canEndEyeBreak(shownAt, now);
  return <div role="dialog" aria-modal="true" aria-label="Eye break" className="fixed inset-0 z-[60] flex items-center justify-center bg-foreground/40 p-4 backdrop-blur-sm">
    <div className="dash-pop w-full max-w-sm rounded-2xl border border-border bg-card p-6 text-center text-card-foreground shadow-2xl">
      <div aria-hidden="true" className="relative mx-auto h-24 w-48">
        <span className="eye-ball absolute left-6 top-4 flex size-16 items-center justify-center rounded-full border-2 border-foreground bg-background"><span className="eye-pupil size-6 rounded-full bg-foreground" /></span>
        <span className="eye-ball absolute right-6 top-4 flex size-16 items-center justify-center rounded-full border-2 border-foreground bg-background"><span className="eye-pupil size-6 rounded-full bg-foreground" /></span>
      </div>
      <h2 className="mt-2 text-lg font-semibold">Eye break! 👀</h2>
      <p className="mt-2 text-sm text-muted-foreground">{pickTip(tip.current)}</p>
      <Button className="mt-5 w-full" disabled={!ok} onClick={() => setShownAt(null)}>{ok ? 'Done, back to work 😄' : `Rest your eyes… ${left}`}</Button>
    </div>
  </div>;
}
