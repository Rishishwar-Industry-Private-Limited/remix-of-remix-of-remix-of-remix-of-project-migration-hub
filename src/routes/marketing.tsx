import { createFileRoute } from '@tanstack/react-router';
import { AtSign, BarChart3, CalendarDays, CheckSquare, ContactRound, FileImage, Inbox, LayoutDashboard, Megaphone, PenSquare, Star, Telescope } from 'lucide-react';
import { DepartmentPage } from '@/components/work/department-page';
import { MarketingDesk } from '@/components/marketing/marketing-desk';

export const Route = createFileRoute('/marketing')({
  staticData: { sitemap: false },
  head: () => ({ meta: [
    { title: 'Marketing Department | RILOYD workspace' }, { name: 'description', content: 'RILOYD Marketing: monthly content calendar, AI captions, automatic posting, post approvals, social inbox and numbers, competitor watch, branded field posters, campaigns and reviews.' },
    { property: 'og:title', content: 'Marketing Department | RILOYD workspace' }, { property: 'og:description', content: 'Plan, approve and track every RILOYD marketing post and campaign.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }, { name: 'robots', content: 'noindex' },
  ] }),
  component: () => <DepartmentPage dash="marketing" workspace="Marketing" first="m-overview" intro="Marketing staff, Administrator and ASM / SM / SSM sign in with their work email."
    groups={[
      { title: 'Plan & publish', items: [{ key: 'm-overview', label: 'Overview', icon: LayoutDashboard }, { key: 'm-calendar', label: 'Content calendar', icon: CalendarDays }, { key: 'm-posts', label: 'Posts', icon: PenSquare }, { key: 'm-approvals', label: 'Approvals', icon: CheckSquare }] },
      { title: 'Grow', items: [{ key: 'm-competitors', label: 'Competitor watch', icon: Telescope }, { key: 'm-posters', label: 'Branded posters', icon: FileImage }, { key: 'm-campaigns', label: 'Campaigns & ROI', icon: Megaphone }, { key: 'm-analytics', label: 'Social numbers', icon: BarChart3 }, { key: 'm-contact-referrals', label: 'App contact referrals', icon: ContactRound }] },
      { title: 'Reputation', items: [{ key: 'm-reviews', label: 'Google reviews', icon: Star }, { key: 'm-inbox', label: 'Social inbox', icon: Inbox }, { key: 'm-accounts', label: 'Brand accounts', icon: AtSign }] },
    ]}
    render={(s, uid) => <MarketingDesk section={s} uid={uid} />} />,
});
