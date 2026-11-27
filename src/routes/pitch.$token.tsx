import { useState } from 'react';
import { createFileRoute, Link, notFound } from '@tanstack/react-router';
import { BadgeCheck, BriefcaseBusiness, Check, Copy, ExternalLink, FileText, PlayCircle, Printer, TrendingUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getPublicPitch } from '@/lib/investment/public-pitch.functions';

const money = (value: number) => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export const Route = createFileRoute('/pitch/$token')({
  staticData: { sitemap: false },
  loader: async ({ params }) => {
    const pitch = await getPublicPitch({ data: { token: params.token } });
    if (!pitch) throw notFound();
    return pitch;
  },
  head: ({ loaderData }) => {
    const name = loaderData?.startupName ?? 'Startup';
    const description = loaderData?.overview?.slice(0, 155) || `${name} funding pitch, business profile and investment opportunity on RILOYD.`;
    return { meta: [
      { title: `${name} | Investment Pitch | RILOYD` }, { name: 'description', content: description },
      { property: 'og:title', content: `${name} | Investment Pitch` }, { property: 'og:description', content: description },
      { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }, { name: 'robots', content: 'noindex' },
    ] };
  },
  errorComponent: ({ error }) => <main className="mx-auto max-w-3xl px-5 py-20" role="alert"><h1 className="text-3xl font-black">Pitch unavailable</h1><p className="mt-3 text-muted-foreground">{error instanceof Error ? error.message : 'Please ask the startup for a new link.'}</p></main>,
  notFoundComponent: () => <main className="mx-auto max-w-3xl px-5 py-20"><h1 className="text-3xl font-black">This pitch link is unavailable</h1><p className="mt-3 text-muted-foreground">The startup may have switched off or replaced this share link.</p></main>,
  component: PublicPitchPage,
});

function PublicPitchPage() {
  const pitch = Route.useLoaderData();
  const [copied, setCopied] = useState(false);
  const copy = async () => { await navigator.clipboard.writeText(window.location.href); setCopied(true); setTimeout(() => setCopied(false), 1800); };
  return <main className="min-h-screen bg-background text-foreground">
    <header className="border-b border-border"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-8"><div><p className="text-xl font-black tracking-tight">RILOYD</p><p className="text-xs text-muted-foreground">Investment Pitch Profile</p></div><div className="flex gap-2 print:hidden"><Button variant="outline" size="sm" onClick={() => void copy()}>{copied ? <Check className="size-4" /> : <Copy className="size-4" />}{copied ? 'Copied' : 'Copy link'}</Button><Button variant="outline" size="sm" onClick={() => window.print()}><Printer className="size-4" />Print / PDF</Button></div></div></header>

    <section className="border-b border-border bg-muted/30"><div className="mx-auto grid max-w-6xl gap-8 px-5 py-12 sm:px-8 lg:grid-cols-[1.3fr_.7fr] lg:py-16"><div><div className="flex flex-wrap items-center gap-2"><span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary"><BadgeCheck className="size-3" />RILOYD reviewed profile</span>{pitch.stage && <span className="rounded-full border border-border px-3 py-1 text-xs">{pitch.stage}</span>}</div><h1 className="mt-5 text-4xl font-black tracking-tight sm:text-6xl">{pitch.startupName}</h1><p className="mt-3 text-sm text-muted-foreground">{[pitch.industry, pitch.location].filter(Boolean).join(' · ')}</p>{pitch.overview && <p className="mt-6 max-w-3xl whitespace-pre-wrap text-base leading-relaxed">{pitch.overview}</p>}</div><dl className="grid content-start gap-3 rounded-2xl border border-border bg-card p-5 shadow-sm"><div><dt className="text-xs text-muted-foreground">Funding requirement</dt><dd className="mt-1 text-3xl font-black text-primary">{money(pitch.fundingRequired)}</dd></div><div className="grid grid-cols-2 gap-3 border-t border-border pt-3"><div><dt className="text-xs text-muted-foreground">Equity offered</dt><dd className="font-bold">{pitch.equityMin ?? '—'}–{pitch.equityMax ?? '—'}%</dd></div><div><dt className="text-xs text-muted-foreground">Post-money valuation</dt><dd className="font-bold">{money(pitch.proposedValuation)}</dd></div><div><dt className="text-xs text-muted-foreground">Ticket size</dt><dd className="text-sm font-semibold">{money(pitch.minimumInvestment)}–{money(pitch.maximumInvestment)}</dd></div><div><dt className="text-xs text-muted-foreground">Instrument</dt><dd className="text-sm font-semibold">{pitch.investmentType?.replaceAll('_', ' ') ?? '—'}</dd></div></div></dl></div></section>

    {pitch.videoUrl && <section className="mx-auto max-w-6xl px-5 py-10 sm:px-8"><div className="mb-4 flex items-center gap-2"><PlayCircle className="size-5 text-primary" /><h2 className="text-2xl font-black">Founder pitch video</h2></div><video className="aspect-video w-full rounded-2xl border border-border bg-muted" controls preload="metadata" src={pitch.videoUrl} aria-label={pitch.videoName ?? `${pitch.startupName} pitch video`} /></section>}

    <section className="mx-auto max-w-6xl px-5 py-10 sm:px-8"><div className="flex items-center gap-2"><FileText className="size-5 text-primary" /><h2 className="text-2xl font-black">Investment pitch</h2></div><div className="mt-5 grid gap-4 md:grid-cols-2">{pitch.pitch.map(section => <article key={section.key} className="rounded-xl border border-border bg-card p-5"><h3 className="font-bold text-primary">{section.label}</h3><p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">{section.value}</p></article>)}</div></section>

    {pitch.business.length > 0 && <section className="border-y border-border bg-muted/20"><div className="mx-auto max-w-6xl px-5 py-10 sm:px-8"><div className="flex items-center gap-2"><BriefcaseBusiness className="size-5 text-primary" /><h2 className="text-2xl font-black">Business & financial profile</h2></div><dl className="mt-5 grid gap-x-8 md:grid-cols-2">{pitch.business.map(field => <div key={field.key} className="border-b border-border py-4"><dt className="text-xs font-semibold text-muted-foreground">{field.label}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm">{field.key === 'website' && /^https?:\/\//.test(field.value) ? <a className="inline-flex items-center gap-1 text-primary underline" href={field.value} target="_blank" rel="noreferrer">{field.value}<ExternalLink className="size-3" /></a> : field.value}</dd></div>)}</dl></div></section>}

    <section className="mx-auto max-w-6xl px-5 py-12 text-center sm:px-8"><TrendingUp className="mx-auto size-7 text-primary" /><h2 className="mt-3 text-2xl font-black">Interested in this opportunity?</h2><p className="mx-auto mt-2 max-w-2xl text-sm text-muted-foreground">Sign in to the verified Investor dashboard for RM-moderated questions, documents and blind bidding. This profile is not investment advice or a guaranteed return.</p><Button asChild className="mt-5"><Link to="/investor">Open Investor dashboard</Link></Button></section>
  </main>;
}
