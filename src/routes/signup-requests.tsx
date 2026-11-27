import { createFileRoute, Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { RegistrationApprovals } from '@/components/accounts/registration-approvals';

export const Route = createFileRoute('/signup-requests')({
  staticData: { sitemap: false },
  head: () => ({ meta: [
    { title: 'Registration approvals | RILOYD' },
    { name: 'description', content: 'Approve Volunteer, Mentor, Investor, Startup and Business registrations and generate their User ID and password.' },
    { property: 'og:title', content: 'Registration approvals | RILOYD' },
    { property: 'og:description', content: 'Approve registrations and generate User ID & Password.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }, { name: 'robots', content: 'noindex' },
  ] }),
  component: SignupRequestsPage,
});

function SignupRequestsPage() {
  const [uid, setUid] = useState<string | null | undefined>(undefined);
  useEffect(() => { void supabase.auth.getUser().then(({ data }) => setUid(data.user?.id ?? null)); }, []);

  if (uid === undefined) return <main className="p-8 text-sm text-muted-foreground">Loading…</main>;
  if (!uid) return <main className="p-8 text-sm">Please <Link to="/login" className="text-primary underline">sign in</Link> first.</main>;
  return <main className="mx-auto w-full max-w-5xl px-4 py-8">
    <RegistrationApprovals />
  </main>;
}
