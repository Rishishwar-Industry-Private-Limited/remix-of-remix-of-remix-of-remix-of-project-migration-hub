import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, Copy, Image as ImageIcon, Pencil, Plus, Send, Trash2, Upload, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { areaCls, Empty, ErrorNote, Field, inputCls, Loading, Panel, Pill, Table, Td } from '@/components/work/common';
import { dateTime, shortDate, todayIST } from '@/lib/requests';
import { addDays, approvalMinutesLeft, captionFor, categoryLabel, countdownText, overLimit, platformLabel, platforms, postStatusLabels, postStatusTone, type MarketingAccess, type PostStatus } from '@/lib/marketing/rules';
import { istLocalToIso, isoToIstLocal, uploadFile, usePeople, usePosts, useSignedUrls, useSlots, type Post, type Slot } from './data';
import { CaptionAssistant, PublishStatus } from './social-tools';

export const StatusTag = ({ status }: { status: string }) => <Pill tone={postStatusTone[status as PostStatus] ?? 'muted'}>{postStatusLabels[status as PostStatus] ?? status}</Pill>;
const refresh = (qc: ReturnType<typeof useQueryClient>) => qc.invalidateQueries({ queryKey: ['mkt'] });

export type Draft = { title?: string; caption?: string; hashtags?: string; slotId?: string | null; platforms?: string[]; ideaSource?: string | null; scheduledAt?: string | null };

/** Create or edit a post for one or more platforms, then save as draft or send to the Marketing Manager. */
export function Composer({ post, start, onClose }: { post?: Post | undefined; start?: Draft | undefined; onClose: () => void }) {
  const qc = useQueryClient();
  const today = todayIST();
  const slots = useSlots(addDays(today, -7), addDays(today, 90));
  const [v, setV] = useState(() => ({
    title: post?.title ?? start?.title ?? '', caption: post?.caption ?? start?.caption ?? '', hashtags: post?.hashtags ?? start?.hashtags ?? '',
    platforms: post?.platforms ?? start?.platforms ?? ['instagram', 'facebook'], media_type: post?.media_type ?? 'image',
    media_paths: post?.media_paths ?? [], slot_id: post?.slot_id ?? start?.slotId ?? '', scheduled: isoToIstLocal(post?.scheduled_at ?? start?.scheduledAt),
    variants: (post?.variants ?? {}) as Record<string, { caption?: string; hashtags?: string }>,
    auto_publish: post?.auto_publish ?? true,
  }));
  const [tab, setTab] = useState<string>('main');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null);
  const urls = useSignedUrls(v.media_paths);
  const togglePlatform = (k: string) => setV(s => ({ ...s, platforms: s.platforms.includes(k) ? s.platforms.filter(p => p !== k) : [...s.platforms, k] }));
  const setVariant = (k: string, field: 'caption' | 'hashtags', text: string) => setV(s => ({ ...s, variants: { ...s.variants, [k]: { ...s.variants[k], [field]: text } } }));
  async function addFiles(files: FileList | null) {
    if (!files?.length) return; setBusy(true); setErr(null);
    try { const paths: string[] = []; for (const f of Array.from(files)) { if (f.size > 50 * 1024 * 1024) throw new Error(`${f.name} is bigger than 50 MB.`); paths.push(await uploadFile('posts', f)); }
      setV(s => ({ ...s, media_paths: [...s.media_paths, ...paths], media_type: paths.length + s.media_paths.length > 1 && s.media_type === 'image' ? 'carousel' : s.media_type })); }
    catch (e) { setErr(e); } finally { setBusy(false); }
  }
  async function save(submit: boolean) {
    setBusy(true); setErr(null);
    const variants = Object.fromEntries(Object.entries(v.variants).filter(([k, x]) => v.platforms.includes(k) && (x.caption?.trim() || x.hashtags?.trim())));
    const row = { title: v.title.trim(), caption: v.caption, hashtags: v.hashtags, platforms: v.platforms, media_type: v.media_type, media_paths: v.media_paths, slot_id: v.slot_id || null, scheduled_at: istLocalToIso(v.scheduled), variants, auto_publish: v.auto_publish };
    try {
      let id = post?.id;
      // Until the social media database update is run, the auto-publish switch is left out instead of blocking the save.
      const noAutoColumn = (e: { message?: string } | null) => Boolean(e && /auto_publish/.test(e.message ?? ''));
      const { auto_publish: _auto, ...withoutAuto } = row;
      if (id) {
        let { error } = await supabase.from('mkt_posts').update(row).eq('id', id);
        if (noAutoColumn(error)) ({ error } = await supabase.from('mkt_posts').update(withoutAuto).eq('id', id));
        if (error) throw error;
      } else {
        let res = await supabase.from('mkt_posts').insert({ ...row, idea_source: start?.ideaSource ?? null }).select('id').single();
        if (noAutoColumn(res.error)) res = await supabase.from('mkt_posts').insert({ ...withoutAuto, idea_source: start?.ideaSource ?? null }).select('id').single();
        if (res.error) throw res.error; id = res.data.id;
      }
      if (submit) { const { error } = await supabase.rpc('mkt_post_submit', { _post: id }); if (error) throw error; }
      toast.success(submit ? 'Sent to the Marketing Manager for approval.' : 'Draft saved.');
      await refresh(qc); onClose();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  }
  const preview = { caption: v.caption, hashtags: v.hashtags, variants: v.variants };
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}><DialogContent className="dash-shell max-h-[94vh] max-w-5xl overflow-y-auto"><DialogHeader><DialogTitle>{post ? `Edit ${post.code}` : 'New post'}</DialogTitle></DialogHeader>
    <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
      <form className="grid gap-4" onSubmit={e => { e.preventDefault(); void save(false); }}>
        <Field label="Post title (for the team)"><input className={inputCls} required minLength={3} maxLength={150} value={v.title} onChange={e => setV({ ...v, title: e.target.value })} placeholder="e.g. Young Innovators — last week to register" /></Field>
        <fieldset><legend className="mb-2 text-xs font-semibold">Platforms</legend><div className="flex flex-wrap gap-2">{platforms.map(p => <label key={p.key} className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm ${v.platforms.includes(p.key) ? 'border-primary bg-primary/5' : 'border-border'}`}><input type="checkbox" className="size-4" checked={v.platforms.includes(p.key)} onChange={() => togglePlatform(p.key)} />{p.label}</label>)}</div></fieldset>
        <div className="flex flex-wrap gap-1 border-b border-border">{['main', ...v.platforms].map(k => <button type="button" key={k} onClick={() => setTab(k)} className={`-mb-px border-b-2 px-3 py-1.5 text-xs font-semibold ${tab === k ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground'}`}>{k === 'main' ? 'Main caption' : platformLabel(k)}</button>)}</div>
        <CaptionAssistant title={v.title} draft={v.caption} platforms={v.platforms} onUse={u => setV(s => ({
          ...s, ...(u.caption !== undefined ? { caption: u.caption } : {}), ...(u.hashtags !== undefined ? { hashtags: u.hashtags } : {}),
          ...(u.variants ? { variants: { ...s.variants, ...Object.fromEntries(Object.entries(u.variants).map(([k, c]) => [k, { ...s.variants[k], caption: c }])) } } : {}),
        }))} />
        {tab === 'main' ? <>
          <Field label="Caption"><textarea className={`${areaCls} min-h-36`} value={v.caption} onChange={e => setV({ ...v, caption: e.target.value })} placeholder="Write the post text. Use the platform tabs to change it for one platform." /></Field>
          <Field label="Hashtags"><input className={inputCls} value={v.hashtags} onChange={e => setV({ ...v, hashtags: e.target.value })} placeholder="#RILOYD #Startups #Funding" /></Field>
        </> : <>
          <p className="text-xs text-muted-foreground">Leave blank to use the main caption on {platformLabel(tab)}.</p>
          <Field label={`${platformLabel(tab)} caption`}><textarea className={`${areaCls} min-h-36`} value={v.variants[tab]?.caption ?? ''} onChange={e => setVariant(tab, 'caption', e.target.value)} /></Field>
          <Field label={`${platformLabel(tab)} hashtags`}><input className={inputCls} value={v.variants[tab]?.hashtags ?? ''} onChange={e => setVariant(tab, 'hashtags', e.target.value)} /></Field>
        </>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Media type"><select className={inputCls} value={v.media_type} onChange={e => setV({ ...v, media_type: e.target.value })}><option value="image">Image</option><option value="carousel">Carousel</option><option value="video">Video / Reel</option><option value="none">Text only</option></select></Field>
          <Field label="Pictures / video (max 50 MB each)"><label className="flex h-9 cursor-pointer items-center gap-2 rounded-md border border-dashed border-input px-3 text-sm text-muted-foreground"><Upload className="size-4" />{busy ? 'Uploading…' : 'Add files'}<input type="file" multiple accept="image/*,video/*" className="sr-only" onChange={e => void addFiles(e.target.files)} /></label></Field>
        </div>
        {v.media_paths.length > 0 && <ul className="flex flex-wrap gap-2">{v.media_paths.map(p => <li key={p} className="relative"><MediaThumb url={urls.data?.get(p)} path={p} /><button type="button" aria-label="Remove file" className="absolute -right-2 -top-2 rounded-full bg-background p-0.5 shadow" onClick={() => setV(s => ({ ...s, media_paths: s.media_paths.filter(x => x !== p) }))}><XCircle className="size-4" /></button></li>)}</ul>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Calendar slot"><select className={inputCls} value={v.slot_id ?? ''} onChange={e => setV({ ...v, slot_id: e.target.value })}><option value="">Not linked to a slot</option>{(slots.data ?? []).map((s: Slot) => <option key={s.id} value={s.id}>{shortDate(s.slot_date)}{s.slot_time ? ` ${s.slot_time.slice(0, 5)}` : ''} · {categoryLabel(s.category)}{s.title ? ` · ${s.title}` : ''}</option>)}</select></Field>
          <Field label="Go-live time (India time)" hint="Blank = the slot's time"><input type="datetime-local" className={inputCls} value={v.scheduled} onChange={e => setV({ ...v, scheduled: e.target.value })} /></Field>
        </div>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 size-4" checked={v.auto_publish} onChange={e => setV({ ...v, auto_publish: e.target.checked })} /><span>Publish automatically at the go-live time<span className="block text-xs text-muted-foreground">After approval, posts go out by themselves on connected Facebook, Instagram and LinkedIn accounts. Other platforms are still posted by hand.</span></span></label>
        <ErrorNote error={err} />
        <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" variant="outline" disabled={busy}>Save draft</Button><Button type="button" disabled={busy || !v.title.trim()} onClick={() => void save(true)}><Send className="size-4" />Submit for approval</Button></div>
      </form>
      <div className="grid content-start gap-3"><p className="text-xs font-semibold text-muted-foreground">Preview</p>
        {!v.platforms.length ? <Empty>Choose a platform to see the preview.</Empty> : v.platforms.map(k => <PlatformPreview key={k} platform={k} text={captionFor(preview, k)} title={v.title} image={urls.data?.get(v.media_paths[0] ?? '')} />)}
      </div>
    </div>
  </DialogContent></Dialog>;
}

function MediaThumb({ url, path }: { url?: string | undefined; path: string }) {
  const video = /\.(mp4|mov|webm|m4v)$/i.test(path);
  if (!url) return <span className="flex size-20 items-center justify-center rounded-md border border-border bg-muted"><ImageIcon className="size-5 text-muted-foreground" /></span>;
  return video ? <video src={url} className="size-20 rounded-md border border-border object-cover" muted /> : <img src={url} alt="Post media" className="size-20 rounded-md border border-border object-cover" />;
}

function PlatformPreview({ platform, text, title, image }: { platform: string; text: string; title: string; image?: string | undefined }) {
  const over = overLimit(platform, text);
  return <article className="rounded-lg border border-border bg-card p-3 text-sm">
    <div className="mb-2 flex items-center justify-between"><span className="text-xs font-bold">{platformLabel(platform)}</span><span className={`text-[11px] ${over ? 'font-semibold text-[var(--dash-danger)]' : 'text-muted-foreground'}`}>{text.length} chars{over ? ` · ${over} over limit` : ''}</span></div>
    {image && <img src={image} alt="" className={`mb-2 w-full rounded-md object-cover ${platform === 'youtube_shorts' ? 'aspect-[9/16] max-h-64' : 'aspect-square max-h-52'}`} />}
    {platform === 'youtube_shorts' && <p className="mb-1 font-semibold">{title}</p>}
    <p className="line-clamp-6 whitespace-pre-wrap text-muted-foreground">{text || 'No caption yet.'}</p>
  </article>;
}

/** All posts with filters; anyone in the team sees the list, authors see their own status. */
export function PostsList({ access, uid, isAdmin, onNew }: { access: MarketingAccess; uid: string; isAdmin: boolean; onNew?: () => void }) {
  const posts = usePosts(); const people = usePeople();
  const [filter, setFilter] = useState<'mine' | 'all' | PostStatus>(access.manager ? 'all' : 'mine');
  const [open, setOpen] = useState<Post | null>(null); const [composing, setComposing] = useState(false);
  const rows = (posts.data ?? []).filter(p => filter === 'all' ? true : filter === 'mine' ? p.author_id === uid : p.status === filter);
  return <Panel title="Posts" actions={<Button size="sm" onClick={() => onNew ? onNew() : setComposing(true)}><Plus className="size-4" />New post</Button>}>
    <div className="mb-3 flex flex-wrap gap-1">{(['mine', 'all', 'draft', 'submitted', 'revision', 'approved', 'published', 'rejected'] as const).map(f => <Button key={f} size="sm" variant={filter === f ? 'default' : 'outline'} onClick={() => setFilter(f)}>{f === 'mine' ? 'My posts' : f === 'all' ? 'All' : postStatusLabels[f]}</Button>)}</div>
    {posts.isPending ? <Loading /> : posts.error ? <ErrorNote error={posts.error} /> : !rows.length ? <Empty>No posts here yet.</Empty> :
      <Table head={['Post', 'Platforms', 'Author', 'Go-live', 'Status']} exportName="marketing-posts">{rows.map(p => <tr key={p.id} className="cursor-pointer hover:bg-muted/40" onClick={() => setOpen(p)}>
        <Td><span className="block font-mono text-xs text-muted-foreground">{p.code}</span><span className="font-medium">{p.title}</span></Td>
        <Td className="text-xs">{p.platforms.map(platformLabel).join(', ')}</Td><Td>{people.data?.get(p.author_id)?.name ?? '—'}</Td>
        <Td>{dateTime(p.scheduled_at)}</Td><Td><StatusTag status={p.status} /></Td></tr>)}</Table>}
    {composing && <Composer onClose={() => setComposing(false)} />}
    {open && <PostDetail post={open} access={access} uid={uid} isAdmin={isAdmin} onClose={() => setOpen(null)} />}
  </Panel>;
}

/** Manager's approval queue with the 24-hour countdown. */
export function ApprovalQueue({ access, uid, isAdmin }: { access: MarketingAccess; uid: string; isAdmin: boolean }) {
  const posts = usePosts(); const people = usePeople(); const [open, setOpen] = useState<Post | null>(null);
  const rows = (posts.data ?? []).filter(p => p.status === 'submitted').sort((a, b) => (a.submitted_at ?? '').localeCompare(b.submitted_at ?? ''));
  return <Panel title="Approvals">
    {!access.manager && <p className="mb-3 text-sm text-muted-foreground">Only the Marketing Manager or Administrator can approve. You can see what is waiting.</p>}
    {posts.isPending ? <Loading /> : !rows.length ? <Empty>Nothing waiting for approval.</Empty> :
      <Table head={['Post', 'Author', 'Platforms', 'Submitted', 'Time to decide']}>{rows.map(p => { const left = approvalMinutesLeft(p.submitted_at ?? p.updated_at); return <tr key={p.id} className="cursor-pointer hover:bg-muted/40" onClick={() => setOpen(p)}>
        <Td><span className="block font-mono text-xs text-muted-foreground">{p.code}</span><span className="font-medium">{p.title}</span></Td><Td>{people.data?.get(p.author_id)?.name ?? '—'}</Td>
        <Td className="text-xs">{p.platforms.map(platformLabel).join(', ')}</Td><Td>{dateTime(p.submitted_at)}</Td>
        <Td><Pill tone={left < 0 ? 'danger' : left < 240 ? 'warning' : 'success'}><Clock className="mr-1 size-3" />{countdownText(left)}</Pill></Td></tr>; })}</Table>}
    {open && <PostDetail post={open} access={access} uid={uid} isAdmin={isAdmin} onClose={() => setOpen(null)} />}
  </Panel>;
}

/** One post: preview per platform, files, history, and the actions this person may take. */
export function PostDetail({ post: initial, access, uid, isAdmin, onClose }: { post: Post; access: MarketingAccess; uid: string; isAdmin: boolean; onClose: () => void }) {
  const qc = useQueryClient(); const posts = usePosts(); const people = usePeople();
  const post = posts.data?.find(p => p.id === initial.id) ?? initial;
  const urls = useSignedUrls(post.media_paths);
  const history = useQuery({ queryKey: ['mkt', 'history', post.id], queryFn: async () => { const { data, error } = await supabase.from('mkt_post_audit_logs').select('*').eq('post_id', post.id).order('created_at', { ascending: false }); if (error) throw error; return data; } });
  const [note, setNote] = useState(''); const [when, setWhen] = useState(isoToIstLocal(post.scheduled_at)); const [links, setLinks] = useState<Record<string, string>>({}); const [override, setOverride] = useState('');
  const [editing, setEditing] = useState(false); const [err, setErr] = useState<unknown>(null); const [busy, setBusy] = useState(false);
  const mine = post.author_id === uid; const editable = (mine && ['draft', 'revision'].includes(post.status)) || access.manager;
  const act = async (fn: () => PromiseLike<{ error: unknown }>, done: string, close = false) => { setBusy(true); setErr(null); const { error } = await fn(); setBusy(false); if (error) { setErr(error); return; } toast.success(done); await refresh(qc); if (close) onClose(); };
  const copy = (t: string) => void navigator.clipboard.writeText(t).then(() => toast.success('Caption copied.'));
  const cleanLinks = useMemo(() => Object.fromEntries(Object.entries(links).filter(([, u]) => u.trim())), [links]);
  if (editing) return <Composer post={post} onClose={() => setEditing(false)} />;
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}><DialogContent className="dash-shell max-h-[94vh] max-w-4xl overflow-y-auto"><DialogHeader><DialogTitle>{post.code} · {post.title}</DialogTitle></DialogHeader>
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3 text-sm"><StatusTag status={post.status} /><span className="text-muted-foreground">By {people.data?.get(post.author_id)?.name ?? '—'}</span><span className="text-muted-foreground">Go-live {dateTime(post.scheduled_at)}</span>{post.published_at && <span className="text-muted-foreground">Published {dateTime(post.published_at)}</span>}</div>
      {post.review_note && <p className="rounded-md border border-border bg-muted/40 p-3 text-sm"><b>Manager's comment:</b> {post.review_note}</p>}
      {post.override_note && <p className="rounded-md border border-[var(--dash-warning)] p-3 text-sm"><b>Administrator override:</b> {post.override_note}</p>}
      {post.media_paths.length > 0 && <div className="flex flex-wrap gap-2">{post.media_paths.map(p => <a key={p} href={urls.data?.get(p)} target="_blank" rel="noreferrer"><MediaThumb url={urls.data?.get(p)} path={p} /></a>)}</div>}
      <div className="grid gap-3 md:grid-cols-2">{post.platforms.map(k => { const text = captionFor(post, k); const live = (post.publish_links as Record<string, string>)[k]; return <div key={k} className="rounded-lg border border-border p-3 text-sm">
        <div className="mb-1 flex items-center justify-between gap-2"><b className="text-xs">{platformLabel(k)}</b><span className="flex gap-1">{live && <a className="text-xs underline" href={live} target="_blank" rel="noreferrer">Live post</a>}<Button size="sm" variant="ghost" onClick={() => copy(text)}><Copy className="size-3.5" />Copy</Button></span></div>
        <p className="whitespace-pre-wrap text-muted-foreground">{text || '—'}</p>{overLimit(k, text) > 0 && <p className="mt-1 text-xs font-semibold text-[var(--dash-danger)]">{overLimit(k, text)} characters over the {platformLabel(k)} limit</p>}</div>; })}</div>

      <PublishStatus post={post} access={access} />

      {access.manager && post.status === 'submitted' && <div className="grid gap-3 rounded-lg border border-border p-4"><p className="text-sm font-semibold">Your decision</p>
        <div className="grid gap-3 sm:grid-cols-2"><Field label="Go-live time (India time)" hint="Blank = the calendar slot's time"><input type="datetime-local" className={inputCls} value={when} onChange={e => setWhen(e.target.value)} /></Field></div>
        <Field label="Comment for the author" hint="Needed when asking for changes or rejecting"><textarea className={areaCls} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Make the font on the poster bigger" /></Field>
        <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={() => void act(() => supabase.rpc('mkt_post_decide', { _post: post.id, _decision: 'approve', _note: note, ...(when ? { _scheduled_at: istLocalToIso(when)! } : {}) }), 'Approved and locked to the calendar.', true)}><CheckCircle2 className="size-4" />Approve</Button>
          <Button variant="outline" disabled={busy} onClick={() => void act(() => supabase.rpc('mkt_post_decide', { _post: post.id, _decision: 'revision', _note: note }), 'Sent back to the author for changes.', true)}>Request changes</Button>
          <Button variant="ghost" disabled={busy} onClick={() => void act(() => supabase.rpc('mkt_post_decide', { _post: post.id, _decision: 'reject', _note: note }), 'Post rejected.', true)}><XCircle className="size-4" />Reject</Button></div></div>}

      {access.manager && (post.status === 'approved' || (isAdmin && ['draft', 'submitted', 'revision'].includes(post.status))) && <div className="grid gap-3 rounded-lg border border-border p-4">
        <p className="text-sm font-semibold">{post.status === 'approved' ? 'Mark as published' : 'Admin override: publish without approval'}</p>
        <p className="text-xs text-muted-foreground">For platforms that are not posted automatically, post it there (copy the caption above) and paste the live links here. Links from automatic posting are added by themselves.</p>
        <div className="grid gap-2 sm:grid-cols-2">{post.platforms.map(k => <Field key={k} label={`${platformLabel(k)} link`}><input type="url" className={inputCls} value={links[k] ?? ''} onChange={e => setLinks({ ...links, [k]: e.target.value })} placeholder="https://" /></Field>)}</div>
        {post.status !== 'approved' && <Field label="Why publish without approval?"><textarea className={areaCls} value={override} onChange={e => setOverride(e.target.value)} /></Field>}
        <Button className="justify-self-start" disabled={busy} onClick={() => void act(() => supabase.rpc('mkt_post_publish', { _post: post.id, _links: cleanLinks, _override_note: override }), 'Marked as published.', true)}>Mark as published</Button></div>}

      <ErrorNote error={err} />
      <div className="flex flex-wrap justify-between gap-2">
        <div className="flex flex-wrap gap-2">{editable && post.status !== 'published' && <Button variant="outline" onClick={() => setEditing(true)}><Pencil className="size-4" />Edit</Button>}
          {mine && ['draft', 'revision'].includes(post.status) && <Button disabled={busy} onClick={() => void act(() => supabase.rpc('mkt_post_submit', { _post: post.id }), 'Sent for approval.', true)}><Send className="size-4" />Submit for approval</Button>}
          {((mine && ['draft', 'revision', 'rejected'].includes(post.status)) || access.manager) && <Button variant="ghost" disabled={busy} onClick={() => { if (window.confirm('Delete this post?')) void act(() => supabase.from('mkt_posts').delete().eq('id', post.id), 'Post deleted.', true); }}><Trash2 className="size-4" />Delete</Button>}</div>
        <Button variant="outline" onClick={onClose}>Close</Button></div>

      <div><p className="mb-2 text-sm font-semibold">History</p>{history.isPending ? <Loading /> : <ul className="grid gap-1 text-xs">{(history.data ?? []).map(h => <li key={h.id} className="flex flex-wrap gap-2 border-b border-border py-1"><span className="text-muted-foreground">{dateTime(h.created_at)}</span><b>{h.action.replace(/_/g, ' ')}</b><span>{people.data?.get(h.actor_id ?? '')?.name ?? ''}</span>{h.note && <span className="text-muted-foreground">— {h.note}</span>}</li>)}</ul>}</div>
    </div>
  </DialogContent></Dialog>;
}
