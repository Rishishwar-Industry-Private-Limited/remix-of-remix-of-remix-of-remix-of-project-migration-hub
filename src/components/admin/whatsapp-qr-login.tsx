// Admin: log the company WhatsApp in by scanning a QR code here (WAHA server), so automatic messages go from it.
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { QrCode, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { wahaLogin } from '@/lib/whatsapp/waha-login.functions';
import { wahaStateInfo } from '@/lib/whatsapp/waha-login';
import { ErrorNote, Loading, Panel, Pill } from '@/components/work/common';

export function WhatsAppQrLogin() {
  const run = useServerFn(wahaLogin); const qc = useQueryClient();
  const q = useQuery({ queryKey: ['waha-login'], queryFn: () => run({ data: { action: 'status' } }), refetchInterval: d => (d.state.data?.state === 'SCAN_QR_CODE' || d.state.data?.state === 'STARTING' ? 4000 : false) });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null);
  const act = async (action: 'start' | 'logout') => {
    if (action === 'logout' && !confirm('Log this WhatsApp out? Automatic messages stop until you scan again.')) return;
    setBusy(true); setErr(null);
    try { qc.setQueryData(['waha-login'], await run({ data: { action } })); } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  const info = wahaStateInfo(q.data?.state ?? 'STOPPED');
  useEffect(() => { if (q.data?.state === 'WORKING') void qc.invalidateQueries({ queryKey: ['admin-messaging-health'] }); }, [q.data?.state, qc]);
  return <Panel title="WhatsApp login (QR scan)" actions={<Button size="sm" variant="outline" disabled={q.isFetching} onClick={() => void q.refetch()}><RefreshCw className="size-3.5" />Check</Button>}>
    {q.isPending ? <Loading /> : <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-start">
      <div className="grid gap-3 text-sm">
        <p><Pill tone={info.tone}>{info.label}</Pill></p>
        {q.data?.number && <p>Connected number: <b>{q.data.number}</b></p>}
        {info.showQr && <ol className="list-decimal space-y-1 pl-5 text-muted-foreground"><li>Open WhatsApp on the company phone.</li><li>Tap ⋮ / Settings → Linked devices → Link a device.</li><li>Point the phone at this QR code. It refreshes by itself.</li></ol>}
        {q.data?.state === 'NOT_SET_UP' && <p className="text-muted-foreground">Open “WhatsApp by QR scan” in the list below, add your WAHA server address and API key, then come back here.</p>}
        <div className="flex flex-wrap gap-2">
          {info.canStart && <Button disabled={busy} onClick={() => void act('start')}><QrCode className="size-4" />{busy ? 'Starting…' : 'Start login'}</Button>}
          {info.canLogout && <Button variant="outline" disabled={busy} onClick={() => void act('logout')}>Log out</Button>}
        </div>
        <p className="text-xs text-muted-foreground">Unofficial WhatsApp link: send moderately — WhatsApp may block numbers that send spam.</p>
        <ErrorNote error={err ?? q.error} />
      </div>
      {info.showQr && (q.data?.qr ? <img src={q.data.qr} alt="WhatsApp login QR code" className="size-56 rounded-lg border border-border bg-background p-2" /> : <p className="text-xs text-muted-foreground">Loading QR…</p>)}
    </div>}
  </Panel>;
}
