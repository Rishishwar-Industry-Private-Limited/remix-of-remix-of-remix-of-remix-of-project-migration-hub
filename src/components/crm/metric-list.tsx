// A card click opens the matching records (leads, payments or Support tickets) in one searchable list.
import { useState, type ReactNode } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../ui/dialog';

export type MetricList = { title: string; head: string[]; rows: { key: string; text: string; cells: ReactNode[] }[] };

export function MetricListDialog({ list, onClose }: { list: MetricList | null; onClose: () => void }) {
  const [q, setQ] = useState('');
  const rows = (list?.rows ?? []).filter(r => !q.trim() || r.text.toLowerCase().includes(q.trim().toLowerCase()));
  return <Dialog open={Boolean(list)} onOpenChange={o => { if (!o) { setQ(''); onClose(); } }}>
    <DialogContent className="dash-shell max-h-[90vh] overflow-y-auto bg-background text-foreground sm:max-w-4xl">
      <DialogHeader><DialogTitle>{list?.title} <span className="text-sm font-normal text-muted-foreground">({list?.rows.length ?? 0})</span></DialogTitle></DialogHeader>
      <input type="search" aria-label="Search this list" value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, mobile, ID…" className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm" />
      {rows.length ? <div className="max-w-full overflow-x-auto rounded-md border border-border"><table className="w-full min-w-[640px] text-sm"><thead className="bg-muted/50 text-left text-xs text-muted-foreground"><tr>{list?.head.map(h => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-border">{rows.map(r => <tr key={r.key}>{r.cells.map((c, i) => <td key={i} className="px-3 py-2 align-top">{c}</td>)}</tr>)}</tbody></table></div>
        : <p className="py-8 text-sm text-muted-foreground">No matching records.</p>}
    </DialogContent>
  </Dialog>;
}
