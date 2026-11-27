import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Lightbulb, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { areaCls, Empty, ErrorNote, Field, inputCls, Loading, Panel, Pill, Table, Td } from '@/components/work/common';
import { shortDate } from '@/lib/requests';
import { canManageCompetitors, platformLabel, platforms, type MarketingAccess } from '@/lib/marketing/rules';
import type { Competitor, CompetitorPost } from './data';
import { Composer, type Draft } from './posts';

const engagement = (p: CompetitorPost) => p.likes + p.comments * 2 + p.shares * 3;

/** Competitor profiles, their top posts and running ads, and one-click "turn into a draft idea". */
export function CompetitorWatch({ access }: { access: MarketingAccess }) {
  const qc = useQueryClient(); const can = canManageCompetitors(access);
  const comps = useQuery({ queryKey: ['mkt', 'competitors'], queryFn: async () => { const { data, error } = await supabase.from('mkt_competitors').select('*').order('name'); if (error) throw error; return data; } });
  const posts = useQuery({ queryKey: ['mkt', 'competitor-posts'], queryFn: async () => { const { data, error } = await supabase.from('mkt_competitor_posts').select('*').order('created_at', { ascending: false }).limit(500); if (error) throw error; return data; } });
  const [adding, setAdding] = useState<'competitor' | 'post' | null>(null); const [idea, setIdea] = useState<Draft | null>(null);
  const [onlyAds, setOnlyAds] = useState(false); const [comp, setComp] = useState('');
  const name = (id: string) => comps.data?.find(c => c.id === id)?.name ?? '—';
  const feed = (posts.data ?? []).filter(p => (!onlyAds || p.kind === 'ad') && (!comp || p.competitor_id === comp)).sort((a, b) => engagement(b) - engagement(a));
  const del = async (table: 'mkt_competitors' | 'mkt_competitor_posts', id: string) => { if (!window.confirm('Delete?')) return; const { error } = await supabase.from(table).delete().eq('id', id); if (error) toast.error(error.message); else void qc.invalidateQueries({ queryKey: ['mkt'] }); };
  return <div className="grid gap-5">
    <Panel title="Competitors" actions={can ? <Button size="sm" onClick={() => setAdding('competitor')}><Plus className="size-4" />Add competitor</Button> : undefined}>
      {comps.isPending ? <Loading /> : comps.error ? <ErrorNote error={comps.error} /> : !comps.data!.length ? <Empty>No competitors tracked yet. Add your top 5–10 competitors.</Empty> :
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{comps.data!.map(c => <article key={c.id} className="rounded-lg border border-border p-3 text-sm">
          <div className="flex items-start justify-between gap-2"><b>{c.name}</b>{can && <Button size="icon" variant="ghost" aria-label={`Delete ${c.name}`} onClick={() => void del('mkt_competitors', c.id)}><Trash2 className="size-4" /></Button>}</div>
          {c.website && <a href={c.website} target="_blank" rel="noreferrer" className="text-xs underline">{c.website}</a>}
          <ul className="mt-2 flex flex-wrap gap-2 text-xs">{Object.entries(c.handles as Record<string, string>).filter(([, h]) => h).map(([k, h]) => <li key={k}><Pill>{platformLabel(k)}: {h}</Pill></li>)}</ul>
          {c.strengths && <p className="mt-2 text-xs"><b>Strengths:</b> {c.strengths}</p>}{c.notes && <p className="mt-1 text-xs text-muted-foreground">{c.notes}</p>}
          <p className="mt-2 text-xs text-muted-foreground">{(posts.data ?? []).filter(p => p.competitor_id === c.id).length} posts tracked · {(posts.data ?? []).filter(p => p.competitor_id === c.id && p.kind === 'ad' && p.ad_running).length} ads running</p>
          <a className="mt-1 inline-flex items-center gap-1 text-xs underline" target="_blank" rel="noreferrer" href={`https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=IN&q=${encodeURIComponent(c.name)}`}>Open in Meta Ad Library <ExternalLink className="size-3" /></a>
        </article>)}</div>}
    </Panel>
    <Panel title="Top content & ads feed" actions={<div className="flex flex-wrap gap-2"><select aria-label="Competitor" className={`${inputCls} h-8 w-auto text-xs`} value={comp} onChange={e => setComp(e.target.value)}><option value="">All competitors</option>{(comps.data ?? []).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <Button size="sm" variant={onlyAds ? 'default' : 'outline'} onClick={() => setOnlyAds(!onlyAds)}>Paid ads only</Button>{can && (comps.data?.length ?? 0) > 0 && <Button size="sm" onClick={() => setAdding('post')}><Plus className="size-4" />Track a post / ad</Button>}</div>}>
      {posts.isPending ? <Loading /> : !feed.length ? <Empty>No competitor posts tracked yet.</Empty> :
        <Table head={['Competitor', 'Post / ad', 'Hook', 'Engagement', '']} exportName="competitor-feed">{feed.map(p => <tr key={p.id}>
          <Td><b>{name(p.competitor_id)}</b><span className="block text-xs text-muted-foreground">{platformLabel(p.platform)} · {shortDate(p.posted_on)}</span></Td>
          <Td>{p.kind === 'ad' ? <Pill tone={p.ad_running ? 'warning' : 'muted'}>{p.ad_running ? 'Ad running' : 'Ad'}</Pill> : <Pill>Organic</Pill>}<span className="mt-1 block text-xs">{p.summary}</span>{p.url && <a href={p.url} target="_blank" rel="noreferrer" className="text-xs underline">Open</a>}</Td>
          <Td className="max-w-64 text-xs font-medium">{p.hook || '—'}</Td>
          <Td className="text-xs tabular-nums">{p.likes} likes · {p.comments} comments · {p.shares} shares{p.views ? ` · ${p.views} views` : ''}</Td>
          <Td><div className="flex gap-1">{access.team && <Button size="sm" variant="outline" onClick={() => setIdea({ title: `Idea from ${name(p.competitor_id)}: ${p.hook || p.summary}`.slice(0, 140), caption: `Our take on: ${p.hook || p.summary}\n\n`, ideaSource: p.id, platforms: [p.platform] })}><Lightbulb className="size-4" />Turn into draft</Button>}
            {can && <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => void del('mkt_competitor_posts', p.id)}><Trash2 className="size-4" /></Button>}</div></Td></tr>)}</Table>}
    </Panel>
    {adding === 'competitor' && <CompetitorForm onClose={() => setAdding(null)} />}
    {adding === 'post' && <CompetitorPostForm competitors={comps.data ?? []} onClose={() => setAdding(null)} />}
    {idea && <Composer start={idea} onClose={() => setIdea(null)} />}
  </div>;
}

function CompetitorForm({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient(); const [v, setV] = useState({ name: '', website: '', strengths: '', notes: '' }); const [h, setH] = useState<Record<string, string>>({}); const [err, setErr] = useState<unknown>(null);
  const save = async (e: React.FormEvent) => { e.preventDefault(); const { error } = await supabase.from('mkt_competitors').insert({ ...v, handles: h }); if (error) setErr(error); else { toast.success('Competitor added.'); void qc.invalidateQueries({ queryKey: ['mkt'] }); onClose(); } };
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}><DialogContent className="dash-shell max-h-[92vh] max-w-lg overflow-y-auto"><DialogHeader><DialogTitle>Add competitor</DialogTitle></DialogHeader>
    <form className="grid gap-3" onSubmit={e => void save(e)}>
      <Field label="Name"><input required className={inputCls} value={v.name} onChange={e => setV({ ...v, name: e.target.value })} /></Field>
      <Field label="Website"><input type="url" className={inputCls} value={v.website} onChange={e => setV({ ...v, website: e.target.value })} placeholder="https://" /></Field>
      <div className="grid gap-2 sm:grid-cols-2">{platforms.map(p => <Field key={p.key} label={`${p.label} handle`}><input className={inputCls} value={h[p.key] ?? ''} onChange={e => setH({ ...h, [p.key]: e.target.value })} /></Field>)}</div>
      <Field label="What they do well"><input className={inputCls} value={v.strengths} onChange={e => setV({ ...v, strengths: e.target.value })} /></Field>
      <Field label="Notes"><textarea className={areaCls} value={v.notes} onChange={e => setV({ ...v, notes: e.target.value })} /></Field>
      <ErrorNote error={err} /><div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button>Add</Button></div>
    </form></DialogContent></Dialog>;
}

function CompetitorPostForm({ competitors, onClose }: { competitors: Competitor[]; onClose: () => void }) {
  const qc = useQueryClient(); const [err, setErr] = useState<unknown>(null);
  const [v, setV] = useState({ competitor_id: competitors[0]?.id ?? '', platform: 'instagram', url: '', posted_on: '', kind: 'organic', ad_running: false, hook: '', summary: '', likes: '0', comments: '0', shares: '0', views: '0' });
  const save = async (e: React.FormEvent) => { e.preventDefault(); const { error } = await supabase.from('mkt_competitor_posts').insert({ ...v, posted_on: v.posted_on || null, likes: Number(v.likes), comments: Number(v.comments), shares: Number(v.shares), views: Number(v.views) }); if (error) setErr(error); else { toast.success('Saved to the feed.'); void qc.invalidateQueries({ queryKey: ['mkt'] }); onClose(); } };
  const num = (k: 'likes' | 'comments' | 'shares' | 'views', l: string) => <Field label={l}><input type="number" min={0} className={inputCls} value={v[k]} onChange={e => setV({ ...v, [k]: e.target.value })} /></Field>;
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}><DialogContent className="dash-shell max-h-[92vh] max-w-lg overflow-y-auto"><DialogHeader><DialogTitle>Track a competitor post or ad</DialogTitle></DialogHeader>
    <form className="grid gap-3" onSubmit={e => void save(e)}>
      <div className="grid gap-3 sm:grid-cols-2"><Field label="Competitor"><select className={inputCls} value={v.competitor_id} onChange={e => setV({ ...v, competitor_id: e.target.value })}>{competitors.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Platform"><select className={inputCls} value={v.platform} onChange={e => setV({ ...v, platform: e.target.value })}>{platforms.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}</select></Field>
        <Field label="Type"><select className={inputCls} value={v.kind} onChange={e => setV({ ...v, kind: e.target.value })}><option value="organic">Organic post</option><option value="ad">Paid ad (Meta Ad Library)</option></select></Field>
        <Field label="Posted on"><input type="date" className={inputCls} value={v.posted_on} onChange={e => setV({ ...v, posted_on: e.target.value })} /></Field></div>
      {v.kind === 'ad' && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.ad_running} onChange={e => setV({ ...v, ad_running: e.target.checked })} />Ad is running now</label>}
      <Field label="Link"><input type="url" className={inputCls} value={v.url} onChange={e => setV({ ...v, url: e.target.value })} placeholder="https://" /></Field>
      <Field label="Winning hook (first line / headline)"><input className={inputCls} value={v.hook} onChange={e => setV({ ...v, hook: e.target.value })} /></Field>
      <Field label="What the post is about"><textarea className={areaCls} value={v.summary} onChange={e => setV({ ...v, summary: e.target.value })} /></Field>
      <div className="grid grid-cols-4 gap-2">{num('likes', 'Likes')}{num('comments', 'Comments')}{num('shares', 'Shares')}{num('views', 'Views')}</div>
      <ErrorNote error={err} /><div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button>Save</Button></div>
    </form></DialogContent></Dialog>;
}
