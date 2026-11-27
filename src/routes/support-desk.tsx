import { createFileRoute } from '@tanstack/react-router';
import { BadgeCheck, BadgeDollarSign, ClipboardCheck, FileText, Headset, LayoutDashboard, Phone, Timer, Banknote, Users, Sparkles, Siren, BookOpen, Star, MessagesSquare } from 'lucide-react';
import { CsatReport, KnowledgeBase } from '@/components/support/knowledge-base';
import { SupportDashboard } from '@/components/support/support-dashboard';
import { LiveChat } from '@/components/support-chat/live-chat';
import { DepartmentPage } from '@/components/work/department-page';
import { Approvals } from '@/components/work/requests';
import { MentorStaffDesk, supportMentorItems } from '@/components/mentor/mentoring';
import { InvestmentStaffDesk, supportInvestmentItems } from '@/components/investment/staff';
import { SupportEscalationMatrixDesk } from '@/components/investment/jury-tagging';
import { GraduationCap } from 'lucide-react';
import { PaymentVerification } from '@/components/payments/payment-verification';

export const Route = createFileRoute('/support-desk')({
  staticData: { sitemap: false },
  head: () => ({ meta: [
    { title: 'Support desk | RILOYD workspace' }, { name: 'description', content: 'RILOYD support desk: customer tickets from the website plus technical and support tickets from employees and volunteers.' },
    { property: 'og:title', content: 'Support desk | RILOYD workspace' }, { property: 'og:description', content: 'Private support workspace for RILOYD.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }, { name: 'robots', content: 'noindex' },
  ] }),
  component: () => <DepartmentPage dash="support" workspace="Support" first="s-overview" intro="Support staff sign in with their work email."
    groups={[
      { title: 'Support manager', items: [{ key: 's-overview', label: 'Overview', icon: LayoutDashboard }, { key: 's-sla', label: 'SLA & escalations', icon: Timer }, { key: 's-matrix', label: 'Routing & escalation matrix', icon: Siren }, { key: 's-incidents', label: 'Incident board', icon: Siren }, { key: 's-refunds', label: 'Cancellations & refunds', icon: Banknote }, { key: 's-team', label: 'Team performance', icon: Users }, { key: 's-csat', label: 'Customer ratings', icon: Star }] },
      { title: 'Support', items: [{ key: 's-chat', label: 'Live chat', icon: MessagesSquare }, { key: 's-inbox', label: 'Unified inbox', icon: Headset }, { key: 's-payments', label: 'All transactions', icon: BadgeCheck }, { key: 's-log', label: 'Log a call / email / WhatsApp', icon: Phone }, { key: 's-ai', label: 'AI ticket helper', icon: Sparkles }, { key: 's-kb', label: 'Knowledge base & SOPs', icon: BookOpen }, { key: 's-queue', label: 'Team tickets', icon: ClipboardCheck }, { key: 's-all', label: 'All internal tickets', icon: FileText }] },
      { title: 'Mentorship support', items: supportMentorItems.map(([key, label]) => ({ key, label, icon: GraduationCap })) },
      { title: 'Investment support', items: supportInvestmentItems.map(([key, label]) => ({ key, label, icon: BadgeDollarSign })) },
    ]}
    render={(s, uid) => s === 's-matrix' ? <SupportEscalationMatrixDesk uid={uid} /> : s.startsWith('is-') ? <InvestmentStaffDesk uid={uid} section={s} /> : s.startsWith('ms-') ? <MentorStaffDesk uid={uid} section={s} /> : s === 's-chat' ? <LiveChat uid={uid} /> : s === 's-payments' ? <PaymentVerification canBulk={false} /> : s === 's-kb' ? <KnowledgeBase uid={uid} /> : s === 's-csat' ? <CsatReport uid={uid} /> : s === 's-all' ? <Approvals uid={uid} mode="dept" dept="support" title="All tickets" /> : s === 's-queue' ? <Approvals uid={uid} title="Tickets waiting for Support" /> : <SupportDashboard uid={uid} section={s === 's-customers' ? 's-inbox' : s} />} />,
});
