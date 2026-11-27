import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { istClock } from '@/lib/care/companion';
import { isMissingSetup } from '@/lib/care/work-time';
type Report = { id: string; user_id: string; edition: string; summary: Record<string, unknown> };
/** Mount inside the existing Admin/HR gate. RLS is the final read boundary. */
export function WorkTimeReports() {
  const [day, setDay] = useState(() => istClock(Date.now()).day);
  const [rows, setRows] = useState<Report[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [status, setStatus] = useState('Loading reports…');
  useEffect(() => {
    let cancelled = false;
    const db = supabase as SupabaseClient;
    setRows([]); setStatus('Loading reports…');
    void (async () => {
      const { data, error } = await db.from('daily_work_reports').select('id,user_id,edition,summary').eq('day', day).order('user_id');
      if (cancelled) return;
      if (error) { setStatus(isMissingSetup(error) ? 'Work reports need database setup.' : 'Reports could not be loaded.'); return; }
      const reports = (data ?? []) as Report[];
      const ids = [...new Set(reports.map(r => r.user_id))];
      let nextNames: Record<string, string> = {};
      if (ids.length) {
        const profiles = await db.from('profiles').select('id,display_name').in('id', ids);
        nextNames = Object.fromEntries((profiles.data ?? []).map(p => [p.id, p.display_name]));
      }
      if (!cancelled) { setRows(reports); setNames(nextNames); setStatus(reports.length ? '' : 'No reports for this date. Reports appear after the scheduled job runs.'); }
    })().catch(() => { if (!cancelled) setStatus('Reports could not be loaded.'); });
    return () => { cancelled = true; };
  }, [day]);
  const metric = (row: Report, key: string) => typeof row.summary[key] === 'number' ? String(row.summary[key]) : '—';
  return <section className="space-y-4 rounded-xl border border-border bg-card p-4 text-card-foreground">
    <h2 className="text-lg font-semibold">Daily work reports</h2>
    <label className="flex items-center gap-2 text-sm">IST date <input type="date" value={day} onChange={e => { if (e.target.value) setDay(e.target.value); }} className="rounded-md border border-input bg-background px-3 py-2 text-foreground" /></label>
    <p className="text-xs text-muted-foreground">Visible-tab time estimates, not attendance or productivity scores. No screen, input content or page contents are recorded.</p>
    {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
    {rows.length > 0 && <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead><tr>{['Employee','Edition','Open min','Active min','Leads','Calls','Tasks done','Collections','Verified ₹'].map(h => <th key={h} className="whitespace-nowrap border-b border-border p-2">{h}</th>)}</tr></thead>
      <tbody>{rows.map(r => <tr key={r.id}><td className="border-b border-border p-2">{names[r.user_id] || r.user_id}</td><td className="p-2">{r.edition}</td>{['open_minutes','active_minutes','leads_created','calls_logged','tasks_done','collections_recorded','verified_amount'].map(k => <td key={k} className="p-2">{metric(r,k)}</td>)}</tr>)}</tbody>
    </table></div>}
  </section>;
}
