import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { BadgeDollarSign, Calculator, FileSignature, FileText, GraduationCap, Headset, Landmark, LayoutDashboard, ListChecks, ShoppingBag, Sparkles, UserRound, UsersRound } from 'lucide-react';
import { useEffect } from 'react';
import { FundingReadinessPipeline, ValuationCalculator } from '@/components/investment/valuation-calculator';
import { supabase } from '@/integrations/supabase/client';
import { AuthForm } from '@/components/auth-form';
import { DashboardGate, DashboardShell } from '@/components/dashboard/shell';
import { useMyDashboards } from '@/hooks/use-my-dashboards';
import { StartupMentoring, startupMentorItems } from '@/components/mentor/mentoring';
import { StartupFunding, startupFundingItems } from '@/components/investment/startup';
import { StartupValuationTagging } from '@/components/investment/jury-tagging';
import { FounderInvestorMatch } from '@/components/investment/founder-investor-match';
import { TermSheetBuilder } from '@/components/investment/term-sheet-builder';
import { GovtGrantsTracker } from '@/components/investment/govt-grants-tracker';
import { PortalDocuments, PortalHome, PortalManpower, PortalProfile, PortalServices, PortalSupport, RegisterCompany } from '@/components/ventures/portal';

export const Route = createFileRoute('/client-portal')({
  staticData: { sitemap: false },
  head: () => ({ meta: [
    { title: 'Client portal | RILOYD Startups & Businesses' }, { name: 'description', content: 'Track your funding stages, upload documents, request RILOYD services, post manpower requirements and get support.' },
    { property: 'og:title', content: 'Client portal | RILOYD' }, { property: 'og:description', content: 'Startup and business portal for RILOYD clients.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }, { name: 'robots', content: 'noindex' },
  ] }),
  component: ClientPortal,
});

const items = [
  { key: 'home', label: 'Funding progress', icon: LayoutDashboard }, { key: 'docs', label: 'Documents', icon: FileText },
  { key: 'services', label: 'Services', icon: ShoppingBag }, { key: 'manpower', label: 'Manpower', icon: UsersRound },
  { key: 'support', label: 'Support', icon: Headset }, { key: 'profile', label: 'Company profile', icon: UserRound },
];

function ClientPortal() {
  const { uid, email, dashboards, loading, refetch } = useMyDashboards(); const qc = useQueryClient();
  const [section, setSection] = useState(() => (typeof window !== 'undefined' && window.location.hash.slice(1)) || 'home');
  useEffect(() => { const on = () => { const h = window.location.hash.slice(1); if (h) setSection(h); }; window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); }, []);
  const signOut = async () => { await qc.cancelQueries(); qc.clear(); await supabase.auth.signOut(); };
  if (uid && dashboards?.includes('portal')) {
    const select = (k: string) => { setSection(k); window.history.replaceState(null, '', `#${k}`); };
    const fundingGroupItems = [
      ...startupFundingItems.map(([key, label]) => ({ key, label, icon: BadgeDollarSign })),
      { key: 'sf-valuation', label: 'Valuation & Jury Tagging', icon: BadgeDollarSign },
      { key: 'sf-valuation-calc', label: 'Valuation Calculator & Balance Sheet', icon: Calculator },
      { key: 'sf-readiness', label: 'Funding Readiness & Compliance', icon: ListChecks },
      { key: 'sf-investor-match', label: 'AI Investor Matchmaking', icon: Sparkles },
      { key: 'sf-term-sheet', label: 'Live Term-Sheet Generator', icon: FileSignature },
      { key: 'sf-grants', label: 'Govt Grants & Schemes', icon: Landmark },
    ];
    return <DashboardShell workspace="Client portal" groups={[{ items }, { title: 'Funding & Investors', items: fundingGroupItems }, { title: 'Mentorship', items: startupMentorItems.map(([key, label]) => ({ key, label, icon: GraduationCap })) }]} active={section} onSelect={select} user={{ name: email, detail: 'Startup / business' }} onSignOut={() => void signOut()}>
      {section === 'sf-valuation-calc' ? <ValuationCalculator uid={uid} /> : section === 'sf-readiness' ? <FundingReadinessPipeline uid={uid} /> : section === 'sf-investor-match' ? <FounderInvestorMatch uid={uid} /> : section === 'sf-term-sheet' ? <TermSheetBuilder uid={uid} /> : section === 'sf-grants' ? <GovtGrantsTracker uid={uid} /> : section === 'sf-valuation' ? <StartupValuationTagging uid={uid} /> : section.startsWith('sf-') ? <StartupFunding uid={uid} section={section} /> : section.startsWith('sm-') ? <StartupMentoring uid={uid} section={section} /> : section === 'docs' ? <PortalDocuments uid={uid} /> : section === 'services' ? <PortalServices uid={uid} /> : section === 'manpower' ? <PortalManpower uid={uid} /> : section === 'support' ? <PortalSupport uid={uid} /> : section === 'profile' ? <PortalProfile uid={uid} /> : <PortalHome uid={uid} />}
    </DashboardShell>;
  }
  return <DashboardGate workspace="Client portal" title={uid ? 'Register your company' : 'Startup & business portal'} intro={!uid ? <>Sign in with the User ID and password generated after your registration is approved. New here? Fill the <Link to="/register/startup" className="font-semibold text-primary underline-offset-4 hover:underline">Startup registration form</Link> or <Link to="/register/business" className="font-semibold text-primary underline-offset-4 hover:underline">Business registration form</Link>.</> : 'Complete your company profile below.'}>
    {uid === undefined || loading ? <p className="text-sm text-muted-foreground">Checking…</p> : !uid ? <AuthForm redirectPath="/client-portal" /> : <RegisterCompany uid={uid} onDone={() => void refetch()} />}
  </DashboardGate>;
}
