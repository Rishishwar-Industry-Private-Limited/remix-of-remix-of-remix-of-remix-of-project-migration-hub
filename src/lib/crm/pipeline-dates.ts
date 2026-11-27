/** Pipeline date filter: leads are kept by the India date they were added. */
export type PipelinePreset = 'all' | 'today' | 'yesterday' | 'week' | 'month' | 'custom';
export const pipelinePresets: [PipelinePreset, string][] = [['all', 'All dates'], ['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'This week'], ['month', 'This month'], ['custom', 'Pick dates']];
export const istDate = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(iso));
const shift = (day: string, n: number) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/** From/to (inclusive, YYYY-MM-DD) for a preset; the week starts on Monday. */
export function presetRange(p: PipelinePreset, today: string, from = '', to = ''): { from: string; to: string } {
  if (p === 'today') return { from: today, to: today };
  if (p === 'yesterday') { const y = shift(today, -1); return { from: y, to: y }; }
  if (p === 'week') { const wd = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; return { from: shift(today, -wd), to: today }; }
  if (p === 'month') return { from: `${today.slice(0, 7)}-01`, to: today };
  if (p === 'custom') return { from, to };
  return { from: '', to: '' };
}
export function inRange<T extends { created_at: string }>(rows: T[], r: { from: string; to: string }): T[] {
  return rows.filter(l => { const d = istDate(l.created_at); return (!r.from || d >= r.from) && (!r.to || d <= r.to); });
}
