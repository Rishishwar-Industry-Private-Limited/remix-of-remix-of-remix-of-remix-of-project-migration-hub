import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ErrorNote, Loading, Empty, Panel, Table, Td, inputCls, areaCls } from '@/components/work/common';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { getContactReferrals, reviewContactReferral } from '@/lib/contact-referrals.functions';
import { whatsappShareUrl } from '@/lib/share/whatsapp';

type Row = Awaited<ReturnType<typeof getContactReferrals>>['rows'][number];
export function MarketingContactReferrals() {
  const get = useServerFn(getContactReferrals); const review = useServerFn(reviewContactReferral); const qc = useQueryClient();
  const query = useQuery({ queryKey: ['mkt','contact-referrals'], queryFn: () => get(), retry: false });
  const [selected, setSelected] = useState<Row | null>(null); const [status, setStatus] = useState<'new'|'reviewed'|'contacted'|'closed'>('new');
  const [note, setNote] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState<unknown>(null);
  async function save() {
    if (!selected) return; setBusy(true); setError(null);
    try { await review({ data: { id: selected.id, status, note } }); await qc.invalidateQueries({ queryKey: ['mkt','contact-referrals'] }); setSelected(null); }
    catch (err) { setError(err); } finally { setBusy(false); }
  }
  const link = selected?.referral_code ? `${window.location.origin}${selected.referral_path}?ref=${encodeURIComponent(selected.referral_code)}` : '';
  return <Panel title="App contact referrals">
    {query.isPending ? <Loading /> : query.error ? <ErrorNote error={query.error} /> : query.data.setupMissing ? <p className="text-sm">Contact referrals are not set up yet.</p> : !query.data.rows.length ? <Empty>No permitted contacts shared yet.</Empty> : <Table head={['Contact','Tag','Referral','Permission','Status','']} exportName="permitted-app-referrals">{query.data.rows.map(r => <tr key={r.id}><Td><b>{r.contact_name || 'Contact'}</b><span className="block text-xs">{r.phone}</span></Td><Td>Mobile app referral</Td><Td>{r.referral_code || 'No code'}<span className="block text-xs text-muted-foreground">{r.referral_path}</span></Td><Td><span className="text-xs">Recipient permission declared<br />{new Date(r.consented_at).toLocaleDateString('en-IN')}</span></Td><Td>{r.status}</Td><Td><Button size="sm" variant="outline" onClick={() => { setSelected(r); setStatus(r.status === 'reviewed' || r.status === 'contacted' || r.status === 'closed' ? r.status : 'new'); setNote(r.team_note); setError(null); }}>Review</Button></Td></tr>)}</Table>}
    <Dialog open={Boolean(selected)} onOpenChange={o => { if (!o) setSelected(null); }}><DialogContent className="dash-shell max-h-[85dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-md"><DialogHeader><DialogTitle>{selected?.contact_name || 'Contact referral'}</DialogTitle><DialogDescription>Permission was declared by the referring user; confirm it before contacting. No automatic message is sent.</DialogDescription></DialogHeader>
      <p className="text-sm">{selected?.phone}</p><label className="grid gap-2 text-sm">Status<select className={inputCls} value={status} onChange={e => { const value=e.target.value; if(value==='new'||value==='reviewed'||value==='contacted'||value==='closed') setStatus(value); }}><option value="new">New</option><option value="reviewed">Reviewed</option><option value="contacted">Contacted</option><option value="closed">Closed</option></select></label>
      <label className="grid gap-2 text-sm">Marketing notes<textarea className={areaCls} maxLength={1000} value={note} onChange={e => setNote(e.target.value)} /></label>
      {link && <label className="grid gap-2 text-sm">Original referral link<input readOnly value={link} className={inputCls} /></label>}
      <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={() => void save()}><Save />Save review</Button>{link && <Button asChild variant="outline"><a href={whatsappShareUrl(`RILOYD: ${link}`)} target="_blank" rel="noopener noreferrer">Share referral draft</a></Button>}</div><ErrorNote error={error} />
    </DialogContent></Dialog>
  </Panel>;
}