import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Send, Star, Trash2 } from 'lucide-react';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { KpiCard } from '@/components/dashboard/shell';
import { areaCls, Empty, ErrorNote, Field, inputCls, Loading, Panel, Pill, Table, Td } from '@/components/work/common';
import { dateTime, shortDate } from '@/lib/requests';
import { canLogReviews, opensSupportTicket, platformLabel, platforms, type MarketingAccess } from '@/lib/marketing/rules';
import { useAccounts, type InboxItem, type Review } from './data';
import { SocialConnections } from './social-tools';
import { replyToInboxItem } from '@/lib/social/social.functions';

const Stars = ({ n }: { n: number }) => <span className="inline-flex" aria-label={`${n} stars`}>{[1, 2, 3, 4, 5].map(i => <Star key={i} className="size-3.5" style={{ color: i <= n ? 'var(--dash-warning)' : 'var(--muted-foreground)', fill: i <= n ? 'var(--dash-warning)' : 'none' }} />)}</span>;

/** Google Business (and other) reviews per branch; 1★/2★ open a Support ticket automatically. */
export function ReviewsHub({ access }: { access: MarketingAccess }) {
  const qc = useQueryClient(); const can = canLogReviews(access);
  const q = useQuery({ queryKey: ['mkt', 'reviews'], queryFn: async () => { const { data, error } = await supabase.from('mkt_reviews').select('*').order('review_date', { ascending: false }).order('created_at', { ascending: false }).limit(500); if (error) throw error; return data; } });
  const tickets = useQuery({ queryKey: ['mkt', 'review-tickets', q.dataUpdatedAt], enabled: (q.data ?? []).some(r => r.ticket_id), queryFn: async () => { const { data, error } = await supabase.rpc('mkt_review_tickets'); if (error) throw error; return new Map((data ?? []).map(t => [t.review_id, t])); } });
  const [adding, setAdding] = useState(false); const [loc, setLoc] = useState(''); const [reply, setReply] = useState<Review | null>(null);
  const rows = (q.data ?? []).filter(r => !loc || r.location === loc);
  const locations = [...new Set((q.data ?? []).map(r => r.location).filter(Boolean))];
  const avg = rows.length ? Math.round((rows.reduce((a, r) => a + r.rating, 0) / rows.length) * 10) / 10 : 0;
  return <div className="grid gap-5">
    <div className="grid gap-3 sm:grid-cols-3"><KpiCard label="Average rating" value={rows.length ? `${avg} ★` : '—'} note={`${rows.length} reviews`} /><KpiCard label="Low ratings (1–2★)" value={rows.filter(r => opensSupportTicket(r.rating)).length} note="Each opened a Support ticket" tone="danger" /><KpiCard label="Waiting for a reply" value={rows.filter(r => !r.reply).length} tone="warning" /></div>
    <Panel title="Review monitor" actions={<div className="flex gap-2">{locations.length > 0 && <select aria-label="Branch" className={`${inputCls} h-8 w-auto text-xs`} value={loc} onChange={e => setLoc(e.target.value)}><option value="">All branches</option>{locations.map(l => <option key={l} value={l}>{l}</option>)}</select>}{can && <Button size="sm" onClick={() => setAdding(true)}><Plus className="size-4" />Add review</Button>}</div>}>
      {q.isPending ? <Loading /> : q.error ? <ErrorNote error={q.error} /> : !rows.length ? <Empty>No reviews recorded yet.</Empty> :
        <Table head={['Review', 'Branch', 'Rating', 'Support ticket', 'Reply', '']} exportName="marketing-reviews">{rows.map(r => { const t = tickets.data?.get(r.id); return <tr key={r.id}>
          <Td><b>{r.reviewer_name || 'Reviewer'}</b><span className="block text-xs text-muted-foreground">{r.platform === 'google' ? 'Google' : platformLabel(r.platform)} · {shortDate(r.review_date)}</span><span className="block max-w-80 text-xs">{r.review_text}</span>{r.url && <a href={r.url} target="_blank" rel="noreferrer" className="text-xs underline">Open</a>}</Td>
          <Td>{r.location || '—'}</Td><Td><Stars n={r.rating} /></Td>
          <Td>{r.ticket_id ? <Pill tone={t?.status === 'resolved' || t?.status === 'closed' ? 'success' : 'danger'}>{t?.ticket_code || 'Ticket'} · {t?.status?.replace('_', ' ') ?? 'open'}</Pill> : '—'}</Td>
          <Td className="max-w-64 text-xs">{r.reply || <span className="text-muted-foreground">Not replied</span>}</Td>
          <Td><div className="flex gap-1">{can && <Button size="sm" variant="outline" onClick={() => setReply(r)}>Reply</Button>}{access.manager && <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => { if (window.confirm('Delete this review?')) void supabase.from('mkt_reviews').delete().eq('id', r.id).then(() => qc.invalidateQueries({ queryKey: ['mkt'] })); }}><Trash2 className="size-4" /></Button>}</div></Td></tr>; })}</Table>}
    </Panel>
    {adding && <ReviewForm onClose={() => setAdding(false)} />}
    {reply && <ReplyForm review={reply} onClose={() => setReply(null)} />}
  </div>;
}

function ReviewForm({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient(); const [err, setErr] = useState<unknown>(null);
  const [v, setV] = useState({ platform: 'google', location: '', reviewer_name: '', reviewer_phone: '', rating: 5, review_text: '', review_date: new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10), url: '' });
  const save = async (e: React.FormEvent) => { e.preventDefault(); const { error } = await supabase.from('mkt_reviews').insert(v); if (error) setErr(error); else { toast.success(opensSupportTicket(v.rating) ? 'Review saved. A Support ticket was opened so the team can call the customer.' : 'Review saved.'); void qc.invalidateQueries({ queryKey: ['mkt'] }); onClose(); } };
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}><DialogContent className="dash-shell max-h-[92vh] max-w-lg overflow-y-auto"><DialogHeader><DialogTitle>Add review</DialogTitle></DialogHeader>
    <form className="grid gap-3" onSubmit={e => void save(e)}>
      <div className="grid gap-3 sm:grid-cols-2"><Field label="Where"><select className={inputCls} value={v.platform} onChange={e => setV({ ...v, platform: e.target.value })}><option value="google">Google Business</option>{platforms.filter(p => p.key !== 'google_business').map(p => <option key={p.key} value={p.key}>{p.label}</option>)}</select></Field>
        <Field label="Branch / location"><input className={inputCls} value={v.location} onChange={e => setV({ ...v, location: e.target.value })} placeholder="e.g. Patna office" /></Field>
        <Field label="Reviewer name"><input className={inputCls} value={v.reviewer_name} onChange={e => setV({ ...v, reviewer_name: e.target.value })} /></Field>
        <Field label="Reviewer phone (if known)"><input className={inputCls} value={v.reviewer_phone} onChange={e => setV({ ...v, reviewer_phone: e.target.value })} /></Field>
        <Field label="Rating"><select className={inputCls} value={v.rating} onChange={e => setV({ ...v, rating: Number(e.target.value) })}>{[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{n} ★</option>)}</select></Field>
        <Field label="Date"><input type="date" className={inputCls} value={v.review_date} onChange={e => setV({ ...v, review_date: e.target.value })} /></Field></div>
      <Field label="Review text"><textarea className={areaCls} value={v.review_text} onChange={e => setV({ ...v, review_text: e.target.value })} /></Field>
      <Field label="Link to the review"><input type="url" className={inputCls} value={v.url} onChange={e => setV({ ...v, url: e.target.value })} placeholder="https://" /></Field>
      {opensSupportTicket(v.rating) && <p className="text-xs font-semibold text-[var(--dash-danger)]">A {v.rating}★ review opens a high-priority Support ticket automatically.</p>}
      <ErrorNote error={err} /><div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button>Save review</Button></div>
    </form></DialogContent></Dialog>;
}

function ReplyForm({ review, onClose }: { review: Review; onClose: () => void }) {
  const qc = useQueryClient(); const [text, setText] = useState(review.reply); const [err, setErr] = useState<unknown>(null);
  const save = async () => { const { error } = await supabase.from('mkt_reviews').update({ reply: text, replied_at: text.trim() ? new Date().toISOString() : null }).eq('id', review.id); if (error) setErr(error); else { toast.success('Reply saved.'); void qc.invalidateQueries({ queryKey: ['mkt'] }); onClose(); } };
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}><DialogContent className="dash-shell max-w-lg"><DialogHeader><DialogTitle>Reply to {review.reviewer_name || 'review'}</DialogTitle></DialogHeader>
    <p className="text-sm text-muted-foreground">{review.review_text}</p>
    <Field label="Reply (post the same text on the platform)"><textarea className={`${areaCls} min-h-28`} value={text} onChange={e => setText(e.target.value)} /></Field>
    <ErrorNote error={err} /><div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => void save()}>Save reply</Button></div></DialogContent></Dialog>;
}

/** One inbox for comments, messages and mentions from every platform. */
export function SocialInbox({ access }: { access: MarketingAccess }) {
  const qc = useQueryClient(); const can = canLogReviews(access);
  const q = useQuery({ queryKey: ['mkt', 'inbox'], queryFn: async () => { const { data, error } = await supabase.from('mkt_inbox').select('*').order('received_at', { ascending: false }).limit(500); if (error) throw error; return data; } });
  const [status, setStatus] = useState<'open' | 'replied' | 'closed' | ''>('open'); const [adding, setAdding] = useState(false); const [open, setOpen] = useState<InboxItem | null>(null);
  const rows = (q.data ?? []).filter(r => !status || r.status === status);
  return <Panel title="Social inbox" actions={<div className="flex flex-wrap gap-1">{(['open', 'replied', 'closed', ''] as const).map(s => <Button key={s || 'all'} size="sm" variant={status === s ? 'default' : 'outline'} onClick={() => setStatus(s)}>{s ? s[0]!.toUpperCase() + s.slice(1) : 'All'}</Button>)}{can && <Button size="sm" onClick={() => setAdding(true)}><Plus className="size-4" />Log a message</Button>}</div>}>
    <p className="mb-3 text-sm text-muted-foreground">New Facebook and Instagram comments and messages arrive here by themselves (marked Live), LinkedIn comments every 30 minutes, and replies are sent back from here. Messages from other platforms can still be logged by hand.</p>
    {q.isPending ? <Loading /> : q.error ? <ErrorNote error={q.error} /> : !rows.length ? <Empty>Nothing here.</Empty> :
      <Table head={['From', 'Message', 'Received', 'Status']}>{rows.map(r => <tr key={r.id} className="cursor-pointer hover:bg-muted/40" onClick={() => setOpen(r)}>
        <Td><b>{r.from_name || r.handle || 'Someone'}</b>{r.source === 'live' && <span className="ml-1"><Pill tone="info">Live</Pill></span>}<span className="block text-xs text-muted-foreground">{platformLabel(r.platform)} · {r.kind}</span></Td>
        <Td className="max-w-96 text-xs">{r.message}</Td><Td className="text-xs">{dateTime(r.received_at)}</Td>
        <Td><Pill tone={r.status === 'open' ? 'warning' : r.status === 'replied' ? 'success' : 'muted'}>{r.status}</Pill></Td></tr>)}</Table>}
    {adding && <InboxForm onClose={() => setAdding(false)} />}
    {open && <InboxReply item={open} can={can} onClose={() => { setOpen(null); void qc.invalidateQueries({ queryKey: ['mkt', 'inbox'] }); }} />}
  </Panel>;
}

function InboxForm({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient(); const [err, setErr] = useState<unknown>(null);
  const [v, setV] = useState({ platform: 'instagram', kind: 'comment', from_name: '', handle: '', message: '', url: '' });
  const save = async (e: React.FormEvent) => { e.preventDefault(); const { error } = await supabase.from('mkt_inbox').insert(v); if (error) setErr(error); else { void qc.invalidateQueries({ queryKey: ['mkt', 'inbox'] }); onClose(); } };
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}><DialogContent className="dash-shell max-w-lg"><DialogHeader><DialogTitle>Log a comment or message</DialogTitle></DialogHeader>
    <form className="grid gap-3" onSubmit={e => void save(e)}>
      <div className="grid gap-3 sm:grid-cols-2"><Field label="Platform"><select className={inputCls} value={v.platform} onChange={e => setV({ ...v, platform: e.target.value })}>{platforms.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}</select></Field>
        <Field label="Type"><select className={inputCls} value={v.kind} onChange={e => setV({ ...v, kind: e.target.value })}><option value="comment">Comment</option><option value="message">Direct message</option><option value="mention">Mention</option></select></Field>
        <Field label="Name"><input className={inputCls} value={v.from_name} onChange={e => setV({ ...v, from_name: e.target.value })} /></Field><Field label="Handle"><input className={inputCls} value={v.handle} onChange={e => setV({ ...v, handle: e.target.value })} /></Field></div>
      <Field label="Message"><textarea required className={areaCls} value={v.message} onChange={e => setV({ ...v, message: e.target.value })} /></Field>
      <Field label="Link"><input type="url" className={inputCls} value={v.url} onChange={e => setV({ ...v, url: e.target.value })} placeholder="https://" /></Field>
      <ErrorNote error={err} /><div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button>Save</Button></div>
    </form></DialogContent></Dialog>;
}

function InboxReply({ item, can, onClose }: { item: InboxItem; can: boolean; onClose: () => void }) {
  const [text, setText] = useState(item.reply); const [err, setErr] = useState<unknown>(null); const [busy, setBusy] = useState(false);
  const send = useServerFn(replyToInboxItem);
  const live = item.source === 'live' && !item.reply_sent_at;
  const save = async (status: 'replied' | 'closed' | 'open') => { const { data: u } = await supabase.auth.getUser(); const { error } = await supabase.from('mkt_inbox').update({ reply: text, status, ...(status === 'replied' ? { replied_at: new Date().toISOString(), replied_by: u.user?.id ?? null } : {}) }).eq('id', item.id); if (error) setErr(error); else onClose(); };
  const sendLive = async () => { setBusy(true); setErr(null); try { const r = await send({ data: { id: item.id, text } }); toast.success(r.message); onClose(); } catch (e) { setErr(e); } finally { setBusy(false); } };
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}><DialogContent className="dash-shell max-w-lg"><DialogHeader><DialogTitle>{item.from_name || item.handle || 'Message'} · {platformLabel(item.platform)}</DialogTitle></DialogHeader>
    <p className="whitespace-pre-wrap text-sm">{item.message}</p>{item.url && <a href={item.url} target="_blank" rel="noreferrer" className="text-xs underline">Open on {platformLabel(item.platform)}</a>}
    {item.reply_sent_at && <p className="text-xs text-[var(--dash-success)]">Reply sent on {platformLabel(item.platform)} · {dateTime(item.reply_sent_at)}</p>}
    {item.reply_error && !item.reply_sent_at && <p className="text-xs text-destructive">Last send failed: {item.reply_error}</p>}
    <Field label={live ? `Reply (sent on ${platformLabel(item.platform)})` : 'Reply'}><textarea disabled={!can || Boolean(item.reply_sent_at)} maxLength={2000} className={`${areaCls} min-h-24`} value={text} onChange={e => setText(e.target.value)} /></Field>
    <ErrorNote error={err} />
    {can && <div className="flex flex-wrap justify-end gap-2"><Button variant="ghost" disabled={busy} onClick={() => void save('closed')}>Close without reply</Button>{item.status !== 'open' && <Button variant="outline" disabled={busy} onClick={() => void save('open')}>Reopen</Button>}
      {live ? <Button disabled={busy || !text.trim()} onClick={() => void sendLive()}><Send className="size-4" />{busy ? 'Sending…' : 'Send reply'}</Button> : !item.reply_sent_at && <Button onClick={() => void save('replied')}>Mark replied</Button>}</div>}</DialogContent></Dialog>;
}

/** The brand's own social accounts (counted as connected accounts on the overview). */
export function BrandAccounts({ access }: { access: MarketingAccess }) {
  const qc = useQueryClient(); const q = useAccounts(); const [v, setV] = useState({ platform: 'instagram', handle: '', url: '', followers: '' }); const [err, setErr] = useState<unknown>(null);
  const add = async (e: React.FormEvent) => { e.preventDefault(); const { error } = await supabase.from('mkt_accounts').insert({ ...v, followers: Number(v.followers || 0) }); if (error) setErr(error); else { setV({ platform: v.platform, handle: '', url: '', followers: '' }); void qc.invalidateQueries({ queryKey: ['mkt', 'accounts'] }); } };
  const del = async (id: string) => { const { error } = await supabase.from('mkt_accounts').delete().eq('id', id); if (error) toast.error(error.message); else void qc.invalidateQueries({ queryKey: ['mkt', 'accounts'] }); };
  return <div className="grid gap-4"><SocialConnections access={access} /><Panel title="Brand accounts">
    {access.manager && <form className="mb-4 grid gap-3 sm:grid-cols-5" onSubmit={e => void add(e)}>
      <Field label="Platform"><select className={inputCls} value={v.platform} onChange={e => setV({ ...v, platform: e.target.value })}>{platforms.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}</select></Field>
      <Field label="Handle / page name"><input required className={inputCls} value={v.handle} onChange={e => setV({ ...v, handle: e.target.value })} /></Field>
      <Field label="Link"><input type="url" className={inputCls} value={v.url} onChange={e => setV({ ...v, url: e.target.value })} /></Field>
      <Field label="Followers"><input type="number" min={0} className={inputCls} value={v.followers} onChange={e => setV({ ...v, followers: e.target.value })} /></Field>
      <Button className="self-end">Add account</Button><div className="sm:col-span-5"><ErrorNote error={err} /></div></form>}
    {q.isPending ? <Loading /> : !q.data?.length ? <Empty>No brand accounts added yet.</Empty> :
      <Table head={['Platform', 'Account', 'Followers', '']}>{q.data.map(a => <tr key={a.id}><Td>{platformLabel(a.platform)}</Td><Td>{a.url ? <a href={a.url} target="_blank" rel="noreferrer" className="underline">{a.handle}</a> : a.handle}</Td><Td className="tabular-nums">{a.followers.toLocaleString('en-IN')}</Td>
        <Td>{access.manager && <Button size="icon" variant="ghost" aria-label="Remove" onClick={() => void del(a.id)}><Trash2 className="size-4" /></Button>}</Td></tr>)}</Table>}
    <p className="mt-2 text-xs text-muted-foreground">Followers of connected accounts update by themselves every 30 minutes.</p>
  </Panel></div>;
}
