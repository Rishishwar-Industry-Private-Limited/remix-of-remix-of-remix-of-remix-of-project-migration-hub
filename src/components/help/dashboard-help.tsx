import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Lightbulb, Search } from 'lucide-react';
import { helpArticles } from '@/lib/help/content';
import type { DashboardKey } from '@/lib/dashboards';
import { articlesForTopic, dashboardHelpTopics, findArticle, findTopic, searchHelp } from '@/lib/help/search';
import { topicIcons } from '@/components/help/help-ui';
import { HelpScreenshot } from '@/components/help/help-screenshot';

/**
 * Help centre inside a dashboard: answers for this dashboard (Admin: every dashboard it can open) plus the shared topics.
 * Answers open in place, so work on screen is kept and nothing is shown on the public website.
 */
export function DashboardHelpCentre({ dash, mine, article, onArticle }: { dash: DashboardKey; mine: readonly DashboardKey[]; article: string | null; onArticle: (slug: string | null) => void }) {
  const topics = useMemo(() => dashboardHelpTopics(dash, mine), [dash, mine]);
  const pool = useMemo(() => helpArticles.filter(a => topics.includes(a.topic)), [topics]);
  const [topic, setTopic] = useState(topics[0]!);
  const [q, setQ] = useState('');
  const results = useMemo(() => searchHelp(q, 12, pool), [q, pool]);
  const open = article ? pool.find(a => a.slug === article) ?? findArticle(article) : undefined;

  if (open) {
    const t = findTopic(open.topic);
    const related = (open.related ?? []).map(s => pool.find(a => a.slug === s)).filter(x => !!x);
    return <div className="mx-auto max-w-3xl">
      <button type="button" onClick={() => onArticle(null)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" />Back to Help centre</button>
      <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-primary">{t?.title}</p>
      <h2 className="mt-1 text-2xl font-semibold leading-tight">{open.title}</h2>
      <p className="mt-2 text-sm text-muted-foreground">{open.summary}</p>
      <HelpScreenshot slug={open.slug} title={open.title} />
      <ol className="mt-6 space-y-3">{open.steps.map((s, n) => <li key={n} className="dash-card flex gap-3 p-4 text-sm leading-relaxed"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{n + 1}</span><span>{s}</span></li>)}</ol>
      {open.tips?.length ? <div className="mt-5 flex gap-3 rounded-xl border border-primary/40 bg-primary/10 p-4 text-sm"><Lightbulb className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" /><div className="space-y-1">{open.tips.map(x => <p key={x}>{x}</p>)}</div></div> : null}
      {related.length > 0 && <div className="mt-8"><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Related answers</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">{related.map(r => <button key={r.slug} type="button" onClick={() => onArticle(r.slug)} className="dash-card p-4 text-left text-sm font-semibold hover:border-primary">{r.title}<span className="mt-1 block text-xs font-normal text-muted-foreground">{r.summary}</span></button>)}</div></div>}
    </div>;
  }

  const list = q.trim() ? results : articlesForTopic(topic);
  return <div className="grid gap-6">
    <div className="dash-card p-5">
      <h2 className="text-lg font-semibold">Help centre</h2>
      <p className="mt-1 text-sm text-muted-foreground">{dash === 'admin' ? 'Step-by-step answers for every dashboard you can open. Pick a dashboard or search.' : 'Step-by-step answers for this dashboard. Pick a topic or search.'}</p>
      <label className="mt-4 flex h-11 items-center gap-3 rounded-lg border border-border bg-background px-3">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search help — e.g. leave, collection, access" aria-label="Search dashboard help" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
      </label>
    </div>
    <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
      <nav aria-label="Help topics" className="dash-card h-fit p-2">
        {topics.map(k => { const t = findTopic(k); if (!t) return null; const Icon = topicIcons[k]; const on = !q.trim() && k === topic; return <button key={k} type="button" aria-current={on ? 'true' : undefined} onClick={() => { setTopic(k); setQ(''); }}
          className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm ${on ? 'bg-primary/10 font-semibold text-primary' : 'text-foreground hover:bg-muted'}`}>
          <Icon className="size-4 shrink-0" aria-hidden="true" /><span className="min-w-0 flex-1 truncate">{t.title}</span><span className="text-xs text-muted-foreground">{articlesForTopic(k).length}</span>
        </button>; })}
      </nav>
      <div className="min-w-0">
        {!q.trim() && <p className="mb-3 text-sm text-muted-foreground">{findTopic(topic)?.blurb}</p>}
        {list.length ? <ul className="grid gap-3 md:grid-cols-2">{list.map(a => <li key={a.slug}><button type="button" onClick={() => onArticle(a.slug)} className="dash-card group flex h-full w-full flex-col p-4 text-left hover:border-primary">
          <span className="text-sm font-semibold">{a.title}</span><span className="mt-1 flex-1 text-sm text-muted-foreground">{a.summary}</span>
          <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-primary">Read answer <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" /></span>
        </button></li>)}</ul>
          : <p className="dash-card p-5 text-sm text-muted-foreground">No answer matches "{q}". Try simpler words.</p>}
      </div>
    </div>
  </div>;
}
