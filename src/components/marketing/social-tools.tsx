// Social media automation on the Marketing screens: AI caption helper, publishing status, account connections and live numbers.
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { BarChart3, CheckCircle2, Facebook, Instagram, Linkedin, Loader2, RefreshCw, Send, Sparkles, XCircle } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from 'recharts';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';
import { areaCls, Empty, ErrorNote, errMsg, Field, inputCls, Loading, Panel, Pill, Table, Td } from '@/components/work/common';
import { dateTime } from '@/lib/requests';
import { platformLabel, type MarketingAccess } from '@/lib/marketing/rules';
import { AUTO_PLATFORMS, engagementRate, isAutoPlatform, readPublishState, sumMetrics } from '@/lib/marketing/social';
import { CAPTION_LANGUAGES, CAPTION_TONES } from '@/lib/marketing/caption-ai';
import { suggestCaption } from '@/lib/marketing/caption-ai.functions';
import { chooseMetaPage, getSocialStatus, publishSocialNow, refreshSocialNumbers, startSocialConnect } from '@/lib/social/social.functions';
import { usePosts, type Post } from './data';

type Suggestion = Awaited<ReturnType<typeof suggestCaption>>;

/** Composer: AI writes hooks, a caption per platform and hashtags from a short brief. Nothing is saved until the person uses it. */
export function CaptionAssistant({ title, draft, platforms, onUse }: {
  title: string; draft: string; platforms: string[];
  onUse: (v: { caption?: string; hashtags?: string; variants?: Record<string, string> }) => void;
}) {
  const ask = useServerFn(suggestCaption);
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ topic: title, details: '', tone: 'friendly', language: 'english', audience: '' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null); const [res, setRes] = useState<Suggestion | null>(null);
  useEffect(() => { if (!v.topic && title) setV(s => ({ ...s, topic: title })); }, [title]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async () => {
    setBusy(true); setErr(null);
    try { setRes(await ask({ data: { ...v, draft, platforms } })); } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  if (!open) return <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setOpen(true)}><Sparkles className="size-4" />AI caption & hashtags</Button>;
  const tags = res?.hashtags.join(' ') ?? '';
  return <section className="grid gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3" aria-label="AI caption helper">
    <div className="flex items-center justify-between"><p className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="size-4 text-primary" />AI caption helper</p><Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Close</Button></div>
    <Field label="What is the post about?"><input className={inputCls} value={v.topic} maxLength={300} onChange={e => setV({ ...v, topic: e.target.value })} placeholder="e.g. Young Innovators 2026 — registrations close Sunday" /></Field>
    <Field label="Key facts to include (optional)" hint="Only facts written here are used — the AI will not invent fees or dates."><textarea className={areaCls} maxLength={1500} value={v.details} onChange={e => setV({ ...v, details: e.target.value })} placeholder="Who it is for, what they get, last date…" /></Field>
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label="Tone"><select className={inputCls} value={v.tone} onChange={e => setV({ ...v, tone: e.target.value })}>{CAPTION_TONES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}</select></Field>
      <Field label="Language"><select className={inputCls} value={v.language} onChange={e => setV({ ...v, language: e.target.value })}>{CAPTION_LANGUAGES.map(l => <option key={l.key} value={l.key}>{l.label}</option>)}</select></Field>
      <Field label="Audience (optional)"><input className={inputCls} maxLength={150} value={v.audience} onChange={e => setV({ ...v, audience: e.target.value })} placeholder="Students, parents, founders…" /></Field>
    </div>
    <ErrorNote error={err} />
    <Button type="button" className="justify-self-start" disabled={busy || v.topic.trim().length < 3 || !platforms.length} onClick={() => void run()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}{busy ? 'Writing…' : res ? 'Write again' : 'Write captions'}</Button>
    {!platforms.length && <p className="text-xs text-muted-foreground">Choose at least one platform first.</p>}
    {res && <div className="grid gap-3 text-sm">
      <div><p className="mb-1 text-xs font-semibold">Opening lines (hooks)</p><ul className="grid gap-1">{res.hooks.map(h => <li key={h} className="flex items-start justify-between gap-2 rounded-md border border-border bg-background p-2"><span>{h}</span><Button type="button" size="sm" variant="ghost" onClick={() => onUse({ caption: `${h}\n\n${draft || res.caption}` })}>Use</Button></li>)}</ul></div>
      <div className="rounded-md border border-border bg-background p-2"><div className="mb-1 flex items-center justify-between"><p className="text-xs font-semibold">Main caption</p><Button type="button" size="sm" variant="ghost" onClick={() => onUse({ caption: res.caption })}>Use</Button></div><p className="whitespace-pre-wrap text-muted-foreground">{res.caption}</p>{res.cta && <p className="mt-1 text-xs"><b>Call to action:</b> {res.cta}</p>}</div>
      {Object.keys(res.variants).length > 0 && <div className="rounded-md border border-border bg-background p-2"><div className="mb-1 flex items-center justify-between"><p className="text-xs font-semibold">Per-platform captions</p><Button type="button" size="sm" variant="ghost" onClick={() => onUse({ variants: res.variants })}>Use all</Button></div>
        {Object.entries(res.variants).map(([k, c]) => <details key={k} className="border-t border-border py-1"><summary className="cursor-pointer text-xs font-semibold">{platformLabel(k)} · {c.length} chars</summary><p className="whitespace-pre-wrap pt-1 text-muted-foreground">{c}</p></details>)}</div>}
      <div className="rounded-md border border-border bg-background p-2"><div className="mb-1 flex items-center justify-between"><p className="text-xs font-semibold">Suggested hashtags</p><Button type="button" size="sm" variant="ghost" onClick={() => onUse({ hashtags: tags })}>Use</Button></div><p className="text-muted-foreground">{tags}</p><p className="mt-1 text-[11px] text-muted-foreground">Suggested from general knowledge, not a live trending list — check before posting.</p></div>
      <div><Button type="button" size="sm" onClick={() => { onUse({ caption: res.caption, hashtags: tags, variants: res.variants }); toast.success('AI text added — review it before saving.'); }}>Use everything</Button></div>
    </div>}
  </section>;
}

const stateTone = { done: 'success', failed: 'danger', processing: 'warning' } as const;
const stateText = { done: 'Published', failed: 'Failed', processing: 'Instagram is processing' } as const;

/** Post detail: what automatic publishing did on each platform, and the manager's "Publish now". */
export function PublishStatus({ post, access }: { post: Post; access: MarketingAccess }) {
  const qc = useQueryClient(); const publish = useServerFn(publishSocialNow); const status = useSocialStatus();
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null);
  const state = readPublishState(post.publish_state);
  const autoOnes = post.platforms.filter(isAutoPlatform);
  const connected = (p: string) => Boolean(status.data && (p === 'facebook' ? status.data.facebook.connected : p === 'instagram' ? status.data.instagram.connected : p === 'linkedin' ? status.data.linkedin.connected : false));
  if (!autoOnes.length && !Object.keys(state).length) return null;
  const run = async () => { setBusy(true); setErr(null); try { const r = await publish({ data: { postId: post.id } }); toast.success(r.published ? 'Published on every platform.' : 'Sent where possible — see the status below.'); await qc.invalidateQueries({ queryKey: ['mkt'] }); } catch (e) { setErr(e); } finally { setBusy(false); } };
  return <div className="grid gap-2 rounded-lg border border-border p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold">Automatic publishing</p><Pill tone={post.auto_publish ? 'info' : 'muted'}>{post.auto_publish ? 'On — goes out at the go-live time' : 'Off — publish by hand'}</Pill></div>
    <ul className="grid gap-1 text-sm">{post.platforms.map(p => { const r = state[p]; return <li key={p} className="flex flex-wrap items-center gap-2">
      <b className="w-32 text-xs">{platformLabel(p)}</b>
      {r ? <Pill tone={stateTone[r.status]}>{stateText[r.status]}{r.tries && r.status === 'failed' ? ` (${r.tries}×)` : ''}</Pill> : !isAutoPlatform(p) ? <Pill>Post by hand</Pill> : connected(p) ? <Pill tone="info">Waiting</Pill> : <Pill>Not connected</Pill>}
      {r?.url && r.status === 'done' && <a className="text-xs underline" href={r.url} target="_blank" rel="noreferrer">Live post</a>}
      {r?.error && <span className="text-xs text-[var(--dash-danger)]">{r.error}</span>}</li>; })}</ul>
    {post.publish_error && !Object.keys(state).length && <p className="text-xs text-[var(--dash-danger)]">{post.publish_error}</p>}
    <ErrorNote error={err} />
    {access.manager && post.status === 'approved' && autoOnes.some(p => connected(p) && state[p]?.status !== 'done') && <Button size="sm" variant="outline" className="justify-self-start" disabled={busy} onClick={() => void run()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}Publish now</Button>}
  </div>;
}

export function useSocialStatus() {
  const get = useServerFn(getSocialStatus);
  return useQuery({ queryKey: ['mkt', 'social-status'], staleTime: 60_000, retry: false, queryFn: () => get() });
}

/** Brand accounts: official Connect buttons (no passwords shared) and what is connected now. */
export function SocialConnections({ access }: { access: MarketingAccess }) {
  const qc = useQueryClient(); const status = useSocialStatus(); const start = useServerFn(startSocialConnect); const choose = useServerFn(chooseMetaPage);
  const [busy, setBusy] = useState(''); const [err, setErr] = useState<unknown>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const ok = q.get('social'); const bad = q.get('social_error');
    if (ok) toast.success(ok === 'meta' ? (q.get('pick') ? 'Facebook connected. Choose the brand page below if it is not the right one.' : 'Facebook & Instagram connected.') : 'LinkedIn connected.');
    if (bad) toast.error(bad);
    if (ok || bad) { window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`); void qc.invalidateQueries({ queryKey: ['mkt', 'social-status'] }); }
  }, [qc]);
  const connect = async (provider: 'meta_social' | 'linkedin_social') => {
    setBusy(provider); setErr(null);
    try { const { url } = await start({ data: { provider, origin: window.location.origin } }); window.location.assign(url); } catch (e) { setErr(e); setBusy(''); }
  };
  const pick = async (pageId: string) => { setBusy('pick'); setErr(null); try { await choose({ data: { pageId } }); toast.success('Brand page changed.'); await qc.invalidateQueries({ queryKey: ['mkt', 'social-status'] }); } catch (e) { setErr(e); } finally { setBusy(''); } };
  const s = status.data;
  const row = (icon: React.ReactNode, name: string, on: boolean, detail: string) => <li className="flex flex-wrap items-center gap-2 rounded-md border border-border p-3 text-sm">{icon}<b>{name}</b>{on ? <Pill tone="success"><CheckCircle2 className="mr-1 size-3" />Connected</Pill> : <Pill><XCircle className="mr-1 size-3" />Not connected</Pill>}<span className="text-xs text-muted-foreground">{detail}</span></li>;
  return <Panel title="Connected accounts (automatic posting, inbox and numbers)">
    {status.isPending ? <Loading /> : status.error ? <ErrorNote error={status.error} /> : s && <div className="grid gap-3">
      <ul className="grid gap-2">
        {row(<Facebook className="size-4 text-primary" />, 'Facebook Page', s.facebook.connected, s.facebook.name)}
        {row(<Instagram className="size-4 text-primary" />, 'Instagram', s.instagram.connected, s.instagram.name || (s.facebook.connected ? 'No Instagram business account is linked to this Page' : ''))}
        {row(<Linkedin className="size-4 text-primary" />, 'LinkedIn company page', s.linkedin.connected, s.linkedin.expired ? 'Login expired — press Connect LinkedIn again' : s.linkedin.expiresAt ? `Reconnect before ${new Date(s.linkedin.expiresAt).toLocaleDateString('en-IN')}` : '')}
      </ul>
      {s.lastError && <p className="rounded bg-destructive/5 p-2 text-xs text-destructive">{s.lastError}</p>}
      {access.manager ? <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={!!busy || !s.metaKeys} onClick={() => void connect('meta_social')}>{busy === 'meta_social' ? <Loader2 className="size-4 animate-spin" /> : <Facebook className="size-4" />}{s.facebook.connected ? 'Reconnect Facebook & Instagram' : 'Connect Facebook & Instagram'}</Button>
        <Button size="sm" variant="outline" disabled={!!busy || !s.linkedinKeys} onClick={() => void connect('linkedin_social')}>{busy === 'linkedin_social' ? <Loader2 className="size-4 animate-spin" /> : <Linkedin className="size-4" />}{s.linkedin.connected ? 'Reconnect LinkedIn' : 'Connect LinkedIn'}</Button>
      </div> : <p className="text-xs text-muted-foreground">The Marketing Manager or Administrator connects the accounts.</p>}
      {access.manager && (!s.metaKeys || !s.linkedinKeys) && <p className="text-xs text-muted-foreground">{!s.metaKeys && 'Facebook & Instagram: Admin first saves the Meta app keys in Admin → Integrations. '}{!s.linkedinKeys && 'LinkedIn: Admin first saves the LinkedIn app keys and company page ID in Admin → Integrations.'}</p>}
      {access.manager && s.pages.length > 1 && <Field label="Brand Facebook Page"><select className={inputCls} disabled={busy === 'pick'} value={s.facebook.pageId} onChange={e => void pick(e.target.value)}>{s.pages.map(p => <option key={p.id} value={p.id}>{p.name}{p.instagram ? ` (Instagram @${p.instagram})` : ''}</option>)}</select></Field>}
      <ErrorNote error={err} />
      <p className="text-xs text-muted-foreground">Signing in happens on Facebook / LinkedIn's own page — nobody shares a password here. X, YouTube Shorts and Google Business are still posted by hand.</p>
    </div>}
  </Panel>;
}

const followConfig = { facebook: { label: 'Facebook', color: 'var(--primary)' }, instagram: { label: 'Instagram', color: 'var(--dash-warning)' }, linkedin: { label: 'LinkedIn', color: 'var(--dash-success)' } } satisfies ChartConfig;
const engConfig = { likes: { label: 'Likes', color: 'var(--primary)' }, comments: { label: 'Comments', color: 'var(--dash-warning)' }, shares: { label: 'Shares', color: 'var(--dash-success)' } } satisfies ChartConfig;
const fmt = (n: number) => new Intl.NumberFormat('en-IN').format(n);

/** Live numbers from the platforms: totals, follower growth, engagement by platform and the best posts. */
export function SocialAnalytics({ access }: { access: MarketingAccess }) {
  const qc = useQueryClient(); const refresh = useServerFn(refreshSocialNumbers); const posts = usePosts();
  const [days, setDays] = useState<7 | 30 | 90>(30); const [busy, setBusy] = useState(false);
  const metrics = useQuery({ queryKey: ['mkt', 'post-metrics'], queryFn: async () => { const { data, error } = await supabase.from('mkt_post_metrics').select('*').limit(2000); if (error) throw error; return data; } });
  const follow = useQuery({ queryKey: ['mkt', 'account-metrics'], queryFn: async () => { const { data, error } = await supabase.from('mkt_account_metrics').select('*').order('day').limit(2000); if (error) throw error; return data; } });
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const byId = useMemo(() => new Map((posts.data ?? []).map(p => [p.id, p])), [posts.data]);
  const rows = (metrics.data ?? []).filter(m => (byId.get(m.post_id)?.published_at ?? '') >= since);
  const total = sumMetrics(rows);
  const platformRows = AUTO_PLATFORMS.map(p => ({ platform: platformLabel(p), ...sumMetrics(rows.filter(r => r.platform === p)) }));
  const followDays = useMemo(() => {
    const map = new Map<string, Record<string, number | string>>();
    for (const f of follow.data ?? []) { if (f.day < since.slice(0, 10)) continue; const d = map.get(f.day) ?? { day: f.day, label: new Date(`${f.day}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }) }; d[f.platform] = f.followers; map.set(f.day, d); }
    return [...map.values()];
  }, [follow.data, since]);
  const latest = (p: string) => [...(follow.data ?? [])].reverse().find(f => f.platform === p)?.followers;
  const top = [...rows].sort((a, b) => (b.likes + b.comments + b.shares + b.saves) - (a.likes + a.comments + a.shares + a.saves)).slice(0, 10);
  const lastFetch = rows.reduce((t, r) => (r.fetched_at > t ? r.fetched_at : t), '');
  const run = async () => { setBusy(true); try { const r = await refresh(); toast.success(r.connected ? `Numbers refreshed for ${r.posts} post(s).` : 'No social account is connected yet.'); await qc.invalidateQueries({ queryKey: ['mkt'] }); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); } };
  const card = (label: string, value: string, hint?: string) => <div className="dash-card p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="text-xl font-bold tabular-nums">{value}</p>{hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}</div>;
  return <div className="grid gap-4">
    <Panel title={<span className="flex items-center gap-2"><BarChart3 className="size-4" />Social numbers</span>} actions={<>
      <div role="group" aria-label="Period" className="inline-flex rounded-md border border-border p-0.5 text-xs">{([7, 30, 90] as const).map(d => <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)} className={`rounded px-2.5 py-1 font-semibold ${days === d ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'}`}>{d} days</button>)}</div>
      {access.staff && <Button size="sm" variant="outline" disabled={busy} onClick={() => void run()}><RefreshCw className={`size-3.5 ${busy ? 'animate-spin' : ''}`} />Refresh now</Button>}</>}>
      <p className="mb-3 text-xs text-muted-foreground">Fetched from Facebook, Instagram and LinkedIn every 30 minutes for posts published from here.{lastFetch && ` Last update ${dateTime(lastFetch)}.`}</p>
      {metrics.isPending ? <Loading /> : metrics.error ? <ErrorNote error={metrics.error} /> : <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
        {card('Reach', fmt(total.reach), 'people who saw a post')}{card('Impressions', fmt(total.impressions))}{card('Likes', fmt(total.likes))}
        {card('Comments', fmt(total.comments))}{card('Shares', fmt(total.shares))}{card('Engagement rate', `${engagementRate(total)}%`, 'interactions per 100 reached')}
      </div>}
    </Panel>
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Follower growth">
        <div className="mb-2 flex flex-wrap gap-3 text-xs">{AUTO_PLATFORMS.map(p => <span key={p}><b>{platformLabel(p)}</b> {latest(p) === undefined ? '—' : fmt(latest(p)!)}</span>)}</div>
        {follow.isPending ? <Loading /> : followDays.length < 1 ? <Empty>Follower numbers appear after the accounts are connected.</Empty> :
          <ChartContainer config={followConfig} className="h-56 w-full"><LineChart data={followDays}><CartesianGrid vertical={false} /><XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={16} /><YAxis width={48} tickLine={false} axisLine={false} /><ChartTooltip content={<ChartTooltipContent />} /><ChartLegend content={<ChartLegendContent />} />
            {AUTO_PLATFORMS.map(p => <Line key={p} dataKey={p} type="monotone" stroke={`var(--color-${p})`} strokeWidth={2} dot={false} connectNulls />)}</LineChart></ChartContainer>}
      </Panel>
      <Panel title="Engagement by platform">
        {!rows.length ? <Empty>No numbers yet for posts in this period.</Empty> :
          <ChartContainer config={engConfig} className="h-56 w-full"><BarChart data={platformRows}><CartesianGrid vertical={false} /><XAxis dataKey="platform" tickLine={false} axisLine={false} /><YAxis width={48} tickLine={false} axisLine={false} /><ChartTooltip content={<ChartTooltipContent />} /><ChartLegend content={<ChartLegendContent />} />
            <Bar dataKey="likes" stackId="a" fill="var(--color-likes)" /><Bar dataKey="comments" stackId="a" fill="var(--color-comments)" /><Bar dataKey="shares" stackId="a" fill="var(--color-shares)" radius={[4, 4, 0, 0]} /></BarChart></ChartContainer>}
      </Panel>
    </div>
    <Panel title="Best posts">
      {!top.length ? <Empty>Publish posts automatically to see their numbers here.</Empty> :
        <Table head={['Post', 'Platform', 'Reach', 'Likes', 'Comments', 'Shares', 'Engagement']} exportName="social-post-numbers">{top.map(r => { const p = byId.get(r.post_id); return <tr key={`${r.post_id}-${r.platform}`}>
          <Td><span className="block font-mono text-xs text-muted-foreground">{p?.code}</span>{p?.title ?? '—'}{r.error && <span className="block text-[11px] text-[var(--dash-danger)]">{r.error}</span>}</Td><Td>{platformLabel(r.platform)}</Td>
          <Td>{fmt(r.reach)}</Td><Td>{fmt(r.likes)}</Td><Td>{fmt(r.comments)}</Td><Td>{fmt(r.shares)}</Td><Td>{engagementRate(r)}%</Td></tr>; })}</Table>}
    </Panel>
  </div>;
}
