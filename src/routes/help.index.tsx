import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { articlesForTopic } from '@/lib/help/search';
import { publicHelpTopics } from '@/lib/help/search';
import { HelpSearch, topicIcons } from '@/components/help/help-ui';
import { StatusTracker } from '@/components/support/status-tracker';
import { SupportTicketSection } from '@/components/support-ticket-form';

export const Route = createFileRoute('/help/')({
  staticData: { sitemap: true },
  validateSearch: (s: Record<string, unknown>): { reference?: string } => (typeof s['reference'] === 'string' && s['reference'].trim() ? { reference: s['reference'].trim().slice(0, 40) } : {}),
  head: () => ({ meta: [
    { title: 'Help & Support | RILOYD' },
    { name: 'description', content: 'RILOYD Help & Support: answers about forms and payments, track your application or form status, and raise a support ticket — no sign-in needed.' },
    { property: 'og:title', content: 'Help & Support | RILOYD' },
    { property: 'og:description', content: 'Find answers, track your application, form or service status, and raise a support ticket with RILOYD.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' },
  ], links: [{ rel: 'canonical', href: '/help' }] }),
  component: HelpSupportPage,
});

/** Public Help & Support: help centre on the left; status tracking above the support ticket on the right. */
function HelpSupportPage() {
  const { reference } = Route.useSearch();
  return <main className="min-h-screen bg-background text-foreground">
    <section className="border-b border-border">
      <div className="mx-auto max-w-[1380px] px-5 pb-10 pt-12 sm:px-6 sm:pt-14 lg:px-12">
        <p className="eyebrow text-[10px] font-bold uppercase text-soft">RILOYD Help &amp; Support</p>
        <h1 className="mt-4 max-w-3xl text-[clamp(2rem,5vw,3.5rem)] font-black uppercase leading-[.95]">How can we <span className="text-primary">help you?</span></h1>
        <p className="mt-4 max-w-2xl text-sm text-soft sm:text-base">Find an answer, check where your application has reached, or raise a ticket with our Support team.</p>
      </div>
    </section>

    <div className="mx-auto grid max-w-[1380px] gap-8 px-5 py-10 sm:px-6 lg:grid-cols-2 lg:gap-10 lg:px-12 lg:py-12">
      <section aria-labelledby="help-centre-title" className="min-w-0">
        <p className="section-label">Help centre</p>
        <h2 id="help-centre-title" className="mt-3 text-2xl font-black uppercase leading-none sm:text-3xl">Find an <span className="text-primary">answer.</span></h2>
        <div className="mt-6"><HelpSearch autoFocus /></div>
        <div className="mt-8 grid gap-8">{publicHelpTopics.map(t => { const Icon = topicIcons[t.key]; return <div key={t.key}>
          <div className="flex items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="size-5" aria-hidden="true" /></span>
            <div><h3 className="text-sm font-bold">{t.title}</h3><p className="text-xs text-soft">{t.blurb}</p></div></div>
          <ul className="mt-3 border-t border-border">{articlesForTopic(t.key).map(a => <li key={a.slug} className="border-b border-border">
            <Link to="/help/$slug" params={{ slug: a.slug }} className="group flex items-center justify-between gap-3 py-3.5 text-sm font-semibold hover:text-primary"><span className="min-w-0"><span className="block">{a.title}</span><span className="mt-0.5 block text-xs font-normal text-soft">{a.summary}</span></span><ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" /></Link>
          </li>)}</ul>
        </div>; })}</div>
        <p className="mt-8 text-xs text-muted-foreground">Working at RILOYD or a volunteer? Your dashboard has its own Help centre — press Help in the top bar after signing in.</p>
      </section>

      <div className="grid min-w-0 content-start gap-6">
        <StatusTracker initialReference={reference ?? ''} />
        <SupportTicketSection />
      </div>
    </div>
  </main>;
}
