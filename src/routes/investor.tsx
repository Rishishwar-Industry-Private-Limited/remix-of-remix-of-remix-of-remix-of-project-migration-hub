import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { BadgeDollarSign } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { AuthForm } from '@/components/auth-form';
import { DashboardGate, DashboardShell } from '@/components/dashboard/shell';
import { useMyDashboards } from '@/hooks/use-my-dashboards';
import { InvestorProfileForm, InvestorWorkspace, investorSections } from '@/components/investment/investor';

export const Route = createFileRoute('/investor')({
  staticData: { sitemap: false },
  head: () => ({ meta: [
    { title: 'Investor dashboard | RILOYD' },
    { name: 'description', content: 'Verified investors discover startups, complete due diligence, ask RM-moderated questions and manage anonymous investment offers.' },
    { property: 'og:title', content: 'Investor dashboard | RILOYD' },
    { property: 'og:description', content: 'Private RILOYD investor marketplace, bidding and portfolio workspace.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }, { name: 'robots', content: 'noindex' },
  ] }),
  component: InvestorPage,
});

const groups = investorSections.map(group => ({ title: group.title, items: group.items.map(([key, label]) => ({ key, label, icon: BadgeDollarSign })) }));

function InvestorPage() {
  const { uid, email, dashboards, loading, refetch } = useMyDashboards();
  const qc = useQueryClient();
  const [section, setSection] = useState(() => (typeof window !== 'undefined' && window.location.hash.slice(1)) || 'i-overview');
  const signOut = async () => { await qc.cancelQueries(); qc.clear(); await supabase.auth.signOut(); };
  if (uid && dashboards?.includes('investor')) {
    const select = (key: string) => { setSection(key); window.history.replaceState(null, '', `#${key}`); window.scrollTo({ top: 0 }); };
    return <DashboardShell workspace="Investor" groups={groups} active={section} onSelect={select} user={{ name: email, detail: 'Investor' }} onSignOut={() => void signOut()}>
      <InvestorWorkspace uid={uid} section={section} />
    </DashboardShell>;
  }
  return <DashboardGate workspace="Investor" title={uid ? 'Investor profile & verification' : 'Investor sign in'} intro={!uid ? <>Sign in with the User ID and password generated after your investor registration is approved. New investor? <Link to="/register/investor" className="font-semibold text-primary underline-offset-4 hover:underline">Fill the investor registration form</Link>.</> : 'Complete your investment profile and submit KYC below.'}>
    {uid === undefined || loading ? <p className="text-sm text-muted-foreground">Checking…</p> : !uid ? <AuthForm redirectPath="/investor" /> : <InvestorProfileForm uid={uid} onDone={() => void refetch()} />}
  </DashboardGate>;
}
