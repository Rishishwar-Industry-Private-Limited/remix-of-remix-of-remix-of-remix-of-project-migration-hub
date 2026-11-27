import { useMyDashboards } from '@/hooks/use-my-dashboards';
import { ErrorNote, Loading } from '@/components/work/common';
import { useMktAccess } from './data';
import { MarketingOverview } from './overview';
import { ContentCalendar } from './calendar';
import { ApprovalQueue, PostsList } from './posts';
import { CompetitorWatch } from './competitors';
import { BrandedPosters } from './field-posters';
import { Campaigns } from './campaigns';
import { BrandAccounts, ReviewsHub, SocialInbox } from './reputation';
import { MarketingContactReferrals } from './contact-referrals';
import { SocialAnalytics } from './social-tools';

/** Opens a menu section of the current dashboard (DepartmentPage follows the address hash). */
const go = (k: string) => { window.location.hash = k; };

/** Marketing Department (RSMMS): every section, with the caller's rights checked by the database. */
export function MarketingDesk({ section, uid }: { section: string; uid: string }) {
  const access = useMktAccess(); const { dashboards } = useMyDashboards();
  const isAdmin = Boolean(dashboards?.includes('admin'));
  if (access.isPending) return <Loading />;
  if (access.error || !access.data) return <ErrorNote error={access.error ?? new Error('Marketing access could not be checked.')} />;
  const a = access.data;
  switch (section) {
    case 'm-calendar': return <ContentCalendar access={a} uid={uid} isAdmin={isAdmin} />;
    case 'm-posts': return <PostsList access={a} uid={uid} isAdmin={isAdmin} />;
    case 'm-approvals': return <ApprovalQueue access={a} uid={uid} isAdmin={isAdmin} />;
    case 'm-competitors': return <CompetitorWatch access={a} />;
    case 'm-posters': return <BrandedPosters access={a} />;
    case 'm-campaigns': return <Campaigns access={a} />;
    case 'm-contact-referrals': return <MarketingContactReferrals />;
    case 'm-reviews': return <ReviewsHub access={a} />;
    case 'm-inbox': return <SocialInbox access={a} />;
    case 'm-accounts': return <BrandAccounts access={a} />;
    case 'm-analytics': return <SocialAnalytics access={a} />;
    default: return <MarketingOverview access={a} go={go} />;
  }
}
