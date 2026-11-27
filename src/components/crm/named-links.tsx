import { Fragment, useEffect, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Link2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '../ui/button';
import { WhatsAppShareButton } from '../whatsapp-share-button';
import { Empty, ErrorNote, Field, inputCls, Loading, Panel, Pill, Table, Td } from '../work/common';
import { referralForms } from '@/lib/referral';
import { namedLinkNameProblem, namedLinkTotals, namedLinkUrls } from '@/lib/referral-named';

type Row = { id: string; code: string; name: string; form_key: string | null; note: string; active: boolean; created_at: string; owner_id: string; owner_name: string;
  forms_total: number; completed: number; in_progress: number; payment_pending: number; paid: number; leads_open: number; leads_won: number; last_form_at: string | null };

const formLabel = (k: string | null) => (k ? referralForms.find(f => f.key === k)?.label ?? k : 'All forms');

/** CRM → My referral links: many named links (one per college, institute, event…) with a record of forms per link. Admin sees everyone's. */
export function NamedReferralLinks({ canCreate, admin = false }: { canCreate: boolean; admin?: boolean }) {
  const qc = useQueryClient(); const [origin, setOrigin] = useState(''); useEffect(() => { setOrigin(window.location.origin); }, []);
  const q = useQuery({ queryKey: ['named-referral-links'], queryFn: async () => { const { data, error } = await supabase.rpc('referral_link_stats'); if (error) throw error; return (data ?? []) as Row[]; } });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null); const [open, setOpen] = useState<string | null>(null); const [f, setF] = useState('');
  const refresh = () => qc.invalidateQueries({ queryKey: ['named-referral-links'] });
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; const d = new FormData(form);
    const name = String(d.get('name') ?? ''); const problem = namedLinkNameProblem(name); if (problem) { setErr(new Error(problem)); return; }
    setBusy(true); setErr(null);
    const { data, error } = await supabase.rpc('referral_link_create', { _name: name.trim(), ...(String(d.get('form') ?? '') ? { _form_key: String(d.get('form')) } : {}), _note: String(d.get('note') ?? '').trim() });
    setBusy(false);
    if (error) { setErr(error); return; }
    form.reset(); toast.success(`Link "${name.trim()}" created.`); setOpen((data as { id: string } | null)?.id ?? null); void refresh();
  }
  const toggle = async (r: Row) => { const { error } = await supabase.from('referral_named_links').update({ active: !r.active }).eq('id', r.id); if (error) toast.error('Could not change the link.'); else { toast.success(r.active ? 'Link switched off. New forms through it are no longer credited to you.' : 'Link switched on.'); void refresh(); } };
  const rename = async (r: Row) => { const name = window.prompt('New name for this link', r.name); if (name === null) return; const p = namedLinkNameProblem(name); if (p) { toast.error(p); return; }
    const { error } = await supabase.from('referral_named_links').update({ name: name.trim() }).eq('id', r.id); if (error) toast.error('Could not rename the link.'); else void refresh(); };
  const copy = (t: string) => void navigator.clipboard.writeText(t).then(() => toast.success('Link copied.')).catch(() => toast.error('Copy failed — select the link and copy it.'));
  const rows = (q.data ?? []).filter(r => !f || `${r.name} ${r.code} ${r.owner_name} ${r.note}`.toLowerCase().includes(f.toLowerCase()));
  const t = namedLinkTotals(rows);
  return <div className="grid gap-5">
    {canCreate && <Panel title={<span className="flex items-center gap-2"><Link2 className="size-4" />Create a named referral link</span>}>
      <p className="mb-3 text-sm text-muted-foreground">Make a separate link for each college, institute or event. Every form sent through it is credited to you, your details show as the coordinator, and the name below is only shown to you (and Administrator) so you can track each link.</p>
      <form className="grid gap-3 sm:grid-cols-4" onSubmit={e => void create(e)}>
        <Field label="Link name"><input name="name" required maxLength={120} className={inputCls} placeholder="e.g. ABC College, Jaipur" /></Field>
        <Field label="Form"><select name="form" className={inputCls} defaultValue=""><option value="">All forms</option>{referralForms.map(x => <option key={x.key} value={x.key}>{x.label}</option>)}</select></Field>
        <Field label="Note (optional)"><input name="note" maxLength={300} className={inputCls} placeholder="e.g. Principal Mr Sharma" /></Field>
        <div className="self-end"><Button disabled={busy}>{busy ? 'Creating…' : 'Create link'}</Button></div>
      </form><ErrorNote error={err} />
    </Panel>}
    <Panel title={`${admin ? 'All named referral links' : 'My named referral links'} (${rows.length})`} actions={<input aria-label="Search links" placeholder="Search name or code" className={`${inputCls} w-52`} value={f} onChange={e => setF(e.target.value)} />}>
      {q.isPending ? <Loading /> : q.error ? <ErrorNote error={q.error} /> : !rows.length ? <Empty>{canCreate ? 'No named links yet. Create one above.' : 'No named links yet.'}</Empty> : <>
        <div className="mb-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
          {[['Forms received', t.forms_total], ['Completed', t.completed], ['Still in progress', t.in_progress], ['Payment pending', t.payment_pending], ['Won leads', t.leads_won]].map(([l, v]) => <div key={l} className="dash-card p-3"><p className="text-xs text-muted-foreground">{l}</p><p className="mt-1 text-xl font-bold tabular-nums">{v}</p></div>)}
        </div>
        <Table head={['Link', ...(admin ? ['Created by'] : []), 'Form', 'Forms', 'Completed', 'In progress', 'Payment pending', 'Paid', 'Open leads', 'Won', 'Last form', 'Status', '']}>{rows.map(r => <Fragment key={r.id}>
          <tr>
            <Td><b>{r.name}</b><span className="block font-mono text-xs text-muted-foreground">{r.code}</span>{r.note && <span className="block text-xs text-muted-foreground">{r.note}</span>}</Td>
            {admin && <Td>{r.owner_name || '—'}</Td>}
            <Td className="text-xs">{formLabel(r.form_key)}</Td>
            <Td className="tabular-nums font-semibold">{r.forms_total}</Td><Td className="tabular-nums">{r.completed}</Td><Td className="tabular-nums">{r.in_progress}</Td><Td className="tabular-nums">{r.payment_pending}</Td><Td className="tabular-nums">{r.paid}</Td>
            <Td className="tabular-nums">{r.leads_open}</Td><Td className="tabular-nums">{r.leads_won}</Td>
            <Td className="whitespace-nowrap text-xs">{r.last_form_at ? new Date(r.last_form_at).toLocaleDateString('en-IN') : '—'}</Td>
            <Td>{r.active ? <Pill tone="success">On</Pill> : <Pill tone="muted">Off</Pill>}</Td>
            <Td><div className="flex flex-wrap gap-1"><Button size="sm" variant="outline" onClick={() => setOpen(open === r.id ? null : r.id)}>{open === r.id ? 'Hide links' : 'Get link'}</Button><Button size="sm" variant="ghost" onClick={() => void rename(r)}>Rename</Button><Button size="sm" variant="ghost" onClick={() => void toggle(r)}>{r.active ? 'Switch off' : 'Switch on'}</Button></div></Td>
          </tr>
          {open === r.id && <tr><td colSpan={admin ? 13 : 12} className="bg-muted/40 p-3"><ul className="grid gap-2">{namedLinkUrls(origin, r.code, r.form_key).map(u => <li key={u.key} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="min-w-0"><span className="block font-semibold">{u.label}</span><code className="break-all text-xs text-muted-foreground">{u.url}</code></span>
            <span className="flex gap-2"><Button size="sm" variant="outline" onClick={() => copy(u.url)}><Copy size={14} />Copy</Button><WhatsAppShareButton text={`${u.label} — RILOYD: ${u.url}`} /></span></li>)}</ul></td></tr>}
        </Fragment>)}</Table>
        <p className="mt-3 text-xs text-muted-foreground">"In progress" means a scholarship form was started but not finished. "Payment pending" counts scholarship forms without a confirmed payment. Other forms count as completed when sent.</p>
      </>}
    </Panel>
  </div>;
}
