import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { GraduationCap } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { AuthForm } from '@/components/auth-form';
import { DashboardGate, DashboardShell } from '@/components/dashboard/shell';
import { useMyDashboards } from '@/hooks/use-my-dashboards';
import { MentorProfileForm, MentorWorkspace, mentorSections } from '@/components/mentor/mentoring';

export const Route = createFileRoute('/mentor')({
  staticData: { sitemap: false },
  head: () => ({ meta: [
    { title: 'Mentor dashboard | RILOYD' }, { name: 'description', content: 'RILOYD mentors manage startups, mentorship requests, sessions, startup access, earnings and withdrawals.' },
    { property: 'og:title', content: 'Mentor dashboard | RILOYD' }, { property: 'og:description', content: 'Private dashboard for RILOYD mentors.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }, { name: 'robots', content: 'noindex' },
  ] }),
  component: MentorPage,
});

const groups = mentorSections.map(g => ({ title: g.title, items: g.items.map(([key, label]) => ({ key, label, icon: GraduationCap })) }));

function MentorPage() {
  const { uid, email, dashboards, loading, refetch } = useMyDashboards(); const qc = useQueryClient();
  const [section, setSection] = useState(() => (typeof window !== 'undefined' && window.location.hash.slice(1)) || 'm-overview');
  const signOut = async () => { await qc.cancelQueries(); qc.clear(); await supabase.auth.signOut(); };
  if (uid && dashboards?.includes('mentor')) {
    const select = (k: string) => { setSection(k); window.history.replaceState(null, '', `#${k}`); window.scrollTo({ top: 0 }); };
    return <DashboardShell workspace="Mentor" groups={groups} active={section} onSelect={select} user={{ name: email, detail: 'Mentor' }} onSignOut={() => void signOut()}>
      <MentorWorkspace uid={uid} section={section} />
    </DashboardShell>;
  }
  return <DashboardGate workspace="Mentor" title={uid ? 'Apply as a RILOYD mentor' : 'Mentor sign in'} intro={!uid ? <>Sign in with the User ID and password generated after your mentor registration is approved. New mentor? <Link to="/register/mentor" className="font-semibold text-primary underline-offset-4 hover:underline">Fill the mentor registration form</Link>.</> : 'Complete your mentor profile below.'}>
    {uid === undefined || loading ? <p className="text-sm text-muted-foreground">Checking…</p> : !uid ? <AuthForm redirectPath="/mentor" /> : <MentorProfileForm uid={uid} onDone={() => void refetch()} />}
  </DashboardGate>;
}
