import { useEffect,useRef,useState,type ReactNode } from 'react';
import { csvCell } from '@/lib/share/whatsapp';
import { TableCsvButton } from '@/components/work/common';
import { isWorkKey, workItems, WorkView } from '@/components/work/work-sections';
import { AuthForm } from '../auth-form';
import { useMutation,useQuery,useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Link,useNavigate } from '@tanstack/react-router';
import { BookUser,FileImage,LayoutDashboard,LayoutGrid,Briefcase,Columns3,Users,CheckSquare,Headphones,Target,UserPlus,Inbox,Sparkles,Plus,Search,RefreshCw,LogOut,Phone,Download,Check,ShieldCheck,HeartHandshake,Link2,Wallet,TrendingUp,Trophy,CalendarClock,AlertTriangle,UserRoundPlus,ArrowRight,FileText,PieChart,Undo2,BarChart3,Shuffle,GraduationCap,Lightbulb,Factory,Coins,Network,Send,Trash2 } from 'lucide-react';
import { DashboardGate,DashboardShell,KpiCard,type ShellGroup } from '../dashboard/shell';
import { TargetGauge } from '../dashboard/target-gauge';
import { gaugeReading } from '@/lib/target-gauge';
import { Button } from '../ui/button';
import { Dialog,DialogContent,DialogHeader,DialogTitle } from '../ui/dialog';
import { getCrm,createCrmLead,moveCrmLead,saveCrmMember,crmAction,crmCustomerLookup,assignCrmLead,crmAcknowledgement,forwardLeadToSupport,deleteCrmLead } from '@/lib/crm.functions';
import { MemberSalaryField } from './member-salary-field';
import { canForwardToSupport,downlineOf,isManagerRole,isSalesRole,roleNames,seniorRoleOf,teamTabsFor } from '@/lib/crm/hierarchy';
import { MyTeamsPanel } from './my-teams';
import { crmRoles,stages,stageLabels,sourceLabels } from '@/lib/crm/rules';
import { supabase } from '@/integrations/supabase/client';
import { LoginSetupFields } from '../accounts/login-setup';
import type { LoginSetup } from '@/lib/accounts/logins';
import { ManufacturersPanel } from './manufacturers';
import { CrmReferralsPanel } from '../staff/referrals-panel';
import { CrmPipeline } from './pipeline';
import { LeadTransactions } from './lead-transactions';
import { transactionsForLead, transactionSummary } from '@/lib/crm/transaction-details';
import { shownTxn } from '@/lib/payments/refs';
import { NewRecordTag,NewRecordsBar,useNewRecords } from '../dashboard/new-records';
import { CrmEnquiryAssistant } from './enquiry-assistant';
import { SalaryTargetTop } from './salary-target';
import { RevenuePeriods } from './revenue-periods';
import { DailySummaryCard } from './daily-summary-card';
import { TeamHighlights } from './team-highlights';
import { OverviewTrio } from './overview-trio';
import { TargetTransferPanel } from './target-transfer';
import { nextRoleOf } from '@/lib/crm/target-transfer';
import { isWaitingLead, isWebsiteLead, websiteRevenue } from '@/lib/crm/form-routing';
import { opensCustomOnLogin, widgetsForRole, type DashWidgetKey } from '@/lib/crm/custom-dashboard';
import { CustomDashboard, useDashboardLayout } from './custom-dashboard';
import { LOST_REASONS, lostReasonNote, lostReasonOf } from '@/lib/crm/pipeline-colors';
import { belowSalaryTarget } from '@/lib/crm/salary-target';
import { canSeeDailySummary } from '@/lib/crm/daily-summary';
import { canUseEnquiryAssistant } from '@/lib/crm/enquiry-triage';
import { CollectionKpis, CollectionsPanel, IncentivePanel, MyBdePanel, companyTargetOf, teamOf, volRevenue } from './sales-money';
import { collectionTotals, unassignedTotals } from '@/lib/crm/incentives';
import { SalesLeaderboard } from './leaderboard';
import { RoleLeaderboard } from './role-leaderboard';
import { roleBoardFor } from '@/lib/crm/leaderboard';
import { PaymentDropoffs } from './payment-dropoffs';
import { CallCoachPanel } from './call-coach';
import { LeadClaimsPanel } from './lead-claims';
import { BackdateForm } from './backdate-form';
import { MentorStaffDesk, rmItems } from '@/components/mentor/mentoring';
import { InvestmentStaffDesk, rmInvestmentItems } from '@/components/investment/staff';
import { RmOperationsDesk, rmOpsItems } from '@/components/investment/rm-desk';
import { TeamInsightsPanel } from './team-insights';
import { CoachingPanel, Customer360, DailyReportPanel, IncentiveCalculator, LeadSourcesPanel, MyDayPanel, RefundPanel, TeamComparePanel, TeamFollowUpsPanel, WorkloadPanel } from './sales-extra';
import { DailyWagePanel, ZeroNudge } from './sales-pay-panel';
import { TeamWorkspace } from '../volunteers/team-workspace';
import { PeopleWorkspace } from '@/components/admin/my-people-dashboard';
import { canCreateVolunteers } from '@/lib/volunteers/rules';
import { BrandedPosters } from '@/components/marketing/field-posters';
import { MyContacts } from './my-contacts';
import { ClientAccounts } from './client-accounts';
import { RegistrationApprovals } from '@/components/accounts/registration-approvals';
import { canAddEmployees, canUseRecruitment, isPendingMember } from '@/lib/crm/sales-team';
import { AddTeamMemberDialog } from './team-requests';
import { NamedReferralLinks } from './named-links';
import { PendingSalesMembers } from '../admin/sales-team-admin';
import { RecruitmentSuite } from '../hr/recruitment/suite';
import { CustomerForms, FormLinkBox } from './customer-forms';
import { formKeyForLead } from '@/lib/referral';
import { CallButton } from './call-button';
import { LeadSummaryPanel, useLeadSummaries } from './lead-ai-summary';
import { OverviewForms, OverviewSupport, OverviewVolunteers } from './overview-sections';
import { inDayRange, indiaDay, overviewRevenueRows, validRange } from '@/lib/crm/overview';
import { MetricListDialog, type MetricList } from './metric-list';
import { canMoveToStage, payStateLabel } from '@/lib/crm/lead-payment';
import { OverviewCharts } from './overview-charts';

type Data=Awaited<ReturnType<typeof getCrm>>;
export type CrmView='customer-forms'|'overview'|'my-dashboard'|'my-day'|'call-coach'|'dsr'|'sources'|'refunds'|'claims'|'team-compare'|'team-followups'|'team-ai'|'workload'|'coaching'|'pipeline'|'contacts'|'tasks'|'drop-offs'|'support'|'targets'|'collections'|'incentives'|'pay'|'my-bde'|'my-teams'|'team'|'inbox'|'ai'|'manufacturers'|'referrals'|'referral-links'|'volunteers'|'recruitment'|'posters'|'my-contacts'|'client-accounts'|'reg-approvals'|`w-${string}`|`rm-${string}`|`ir-${string}`|'my-investors'|'my-mentors'|'my-startups'|'my-jury';
type View=CrmView;
const nav=[{key:'customer-forms',label:'Customer forms',icon:FileText},{key:'overview',label:'Overview',icon:LayoutDashboard},{key:'my-dashboard',label:'Customize dashboard',icon:LayoutGrid},{key:'my-day',label:'My day planner',icon:CalendarClock},{key:'call-coach',label:'Call notes → AI next step',icon:Lightbulb},{key:'dsr',label:'Daily sales report',icon:FileText},{key:'sources',label:'Lead sources',icon:PieChart},{key:'refunds',label:'Cancellations & refunds',icon:Undo2},{key:'claims',label:'Claim unassigned leads',icon:Inbox},{key:'team-ai',label:'Ask AI about my team',icon:Sparkles},{key:'team-followups',label:'Team follow-up reminders',icon:CalendarClock},{key:'team-compare',label:'Team performance',icon:BarChart3},{key:'workload',label:'Distribute & reassign leads',icon:Shuffle},{key:'coaching',label:'Coaching & training',icon:GraduationCap},{key:'pipeline',label:'Sales pipeline',icon:Columns3},{key:'contacts',label:'Customers',icon:Users},{key:'my-contacts',label:'My contacts',icon:BookUser},{key:'reg-approvals',label:'Registration approvals',icon:ShieldCheck},{key:'client-accounts',label:'Create client accounts',icon:UserPlus},{key:'drop-offs',label:'Payment drop-offs',icon:AlertTriangle},{key:'tasks',label:'Tasks & follow-ups',icon:CheckSquare},{key:'support',label:'Support desk',icon:Headphones},{key:'targets',label:'Targets & reports',icon:Target},{key:'collections',label:'Collections',icon:Wallet},{key:'incentives',label:'Incentives',icon:Trophy},{key:'pay',label:'Daily wage & attendance',icon:Coins},{key:'my-teams',label:'My Teams',icon:Network},{key:'my-bde',label:'My BDE',icon:Users},{key:'team',label:'Employees',icon:UserPlus},{key:'inbox',label:'Website leads',icon:Inbox},{key:'ai',label:'AI enquiry helper',icon:Sparkles},{key:'manufacturers',label:'Manufacturer onboarding',icon:Factory},{key:'referrals',label:'BDE/BDM referrals',icon:GraduationCap},{key:'referral-links',label:'My referral links',icon:Link2},{key:'volunteers',label:'My volunteers',icon:HeartHandshake},{key:'recruitment',label:'Recruitment portal',icon:Briefcase},{key:'posters',label:'Branded posters',icon:FileImage}] as const;
const money=(n:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(n);
const input='mt-1 h-10 w-full rounded-md border border-border bg-background px-3 text-sm';

export function CrmWorkspace({initialView='overview'}:{initialView?:CrmView}={}){
 const load=useServerFn(getCrm);const qc=useQueryClient();const navigate=useNavigate();
 const [signedIn,setSignedIn]=useState<boolean|null>(null);
 useEffect(()=>{void supabase.auth.getSession().then(({data})=>setSignedIn(Boolean(data.session)));const {data:sub}=supabase.auth.onAuthStateChange((e,s)=>{setSignedIn(Boolean(s));if(e==='SIGNED_IN')void qc.invalidateQueries({queryKey:['crm']});if(e==='SIGNED_OUT')qc.removeQueries({queryKey:['crm']});});return ()=>sub.subscription.unsubscribe();},[qc]);
 const query=useQuery({queryKey:['crm'],queryFn:()=>load(),retry:false,enabled:signedIn===true});
 const [view,setView]=useState<View>(initialView);
 const layout=useDashboardLayout(signedIn===true);
 const openedCustom=useRef(false);
 // Opens the person's own dashboard instead of Overview after login, when they switched that on.
 useEffect(()=>{if(openedCustom.current||!layout.data)return;openedCustom.current=true;if(opensCustomOnLogin(layout.data.open_on_login,initialView,window.location.hash.slice(1)))setView('my-dashboard');},[layout.data,initialView]);
 useEffect(()=>{const h=window.location.hash.slice(1);if(h&&nav.some(n=>n.key===h))setView(h as View);},[]);const [search,setSearch]=useState('');const [owner,setOwner]=useState('');const [modal,setModal]=useState<'lead'|'task'|'ticket'|'member'|'target'|null>(null);const [addMember,setAddMember]=useState(false);const [selected,setSelected]=useState<string|null>(null);const [error,setError]=useState('');
 const [memberSetup,setMemberSetup]=useState<LoginSetup>({verify:true});const [memberRole,setMemberRole]=useState<string>('BDE');const [targetOwner,setTargetOwner]=useState('');const [handoffNote,setHandoffNote]=useState('');
 const forward=useServerFn(forwardLeadToSupport),createLead=useServerFn(createCrmLead),move=useServerFn(moveCrmLead),saveMember=useServerFn(saveCrmMember),action=useServerFn(crmAction),lookup=useServerFn(crmCustomerLookup),assign=useServerFn(assignCrmLead),removeLead=useServerFn(deleteCrmLead);
 const mutation=useMutation({mutationFn:async(fn:()=>Promise<unknown>)=>fn(),onSuccess:()=>{void qc.invalidateQueries({queryKey:['crm']});setModal(null);setError('');},onError:e=>setError(e.message)});
 const [customer360,setCustomer360]=useState<string|null>(null);const [coachLead,setCoachLead]=useState<string|null>(null);const [lookupValue,setLookupValue]=useState('');const [lookupRows,setLookupRows]=useState<Record<string,unknown>[]>([]);const [note,setNote]=useState('');const [noteKind,setNoteKind]=useState<'note'|'call'|'email'|'meeting'>('note');const [month,setMonth]=useState('');
 const data=query.data;
 const [lostAsk,setLostAsk]=useState<{id:string;reason:string;detail:string}|null>(null);
 const [drill,setDrill]=useState<MetricList|null>(null);const [range,setRange]=useState({from:'',to:''});
 // "New" tags: new leads lose theirs when opened; tickets with "Mark all as seen".
 const leadsNew=useNewRecords('crm-leads'),ticketsNew=useNewRecords('crm-tickets');
 useEffect(()=>{if(selected)leadsNew.open(selected);},[selected,leadsNew]);
 // Hooks must run before the sign-in early return below, or React crashes when data arrives.
 const selectedLeadId=data?.leads.find(l=>l.id===selected)?.id;
 const leadAi=useLeadSummaries(selectedLeadId?[selectedLeadId]:[]);
 async function logout(){await qc.cancelQueries();qc.clear();await supabase.auth.signOut();await navigate({to:'/crm',replace:true});}
 if(!data)return <DashboardGate workspace="Employee CRM" title="Employee sign in" intro="For admin, BDM, BDE, Sales and Support. New employees: create your account, verify your email, then ask the admin to give you CRM access.">
  {signedIn===false&&<AuthForm redirectPath="/crm"/>}
  {signedIn===null||(signedIn&&query.isPending)?<p className="text-sm text-muted-foreground">Checking your workspace…</p>:null}
  {signedIn&&query.error&&<div className="dash-card p-5"><p role="alert" className="text-sm">{query.error.message}</p><div className="mt-4 flex flex-wrap gap-2"><Button asChild><Link to="/login">Go to my dashboard</Link></Button><Button variant="outline" onClick={()=>void query.refetch()}>Check again</Button><Button variant="ghost" onClick={()=>void logout()}><LogOut className="size-4"/>Sign out</Button></div></div>}
 </DashboardGate>;
 const d:Data=data;
 const name=(id:string|null)=>!id?'Unassigned':d.profiles.find(p=>p.user_id===id)?.full_name??(id===d.userId?'You':'Assigned employee');
 const ownerMatch=(o:string|null,w?:string|null)=>!owner||(owner==='__none'?o===null&&!w:owner==='__website'?o===null&&!!w:o===owner);
 const cust=(id:string)=>d.customers.find(c=>c.id===id);
 const visibleLeads=d.leads.filter(l=>ownerMatch(l.owner_id,l.website_lead_at)&&(`${l.title} ${cust(l.customer_id)?.full_name??''} ${cust(l.customer_id)?.customer_code??''}`.toLowerCase().includes(search.toLowerCase())));
 const owners=Array.from(new Set([d.userId,...d.members.filter(m=>m.active).map(m=>m.user_id)]));
 const txnOf=(id:string)=>transactionsForLead(id,d.collections,d.formTransactions).map(transactionSummary).join('\n');
 const lead=d.leads.find(l=>l.id===selected);
 const customer=lead?cust(lead.customer_id):null;
 const chosenMonth=month||new Date().toISOString().slice(0,7);
 const monthly=d.leads.filter(l=>l.updated_at.startsWith(chosenMonth));
 // Whose revenue counts for attendance and daily wage: BDE = own, BDM = the team (BDM + their BDEs).
 const payIds=isSalesRole(d.role)?teamOf(d,d.userId):[d.userId];
 const myDownline=d.role==='admin'?d.members.map(m=>m.user_id):downlineOf(d.userId,d.members);
 const allowedNav=nav.filter(n=>!(d.role==='support'&&['pipeline','inbox','collections','incentives','my-contacts','client-accounts','reg-approvals'].includes(n.key))&&!(n.key==='ai'&&!canUseEnquiryAssistant(d.role))&&!(n.key==='my-bde'&&!['admin','SSM','SM','ASM','BDM'].includes(d.role))&&!(n.key==='my-teams'&&!teamTabsFor(d.role).length)&&!(['incentives','pay'].includes(n.key)&&!(d.role==='admin'||isSalesRole(d.role)))&&!(['my-day','manufacturers','call-coach','dsr','refunds','sources'].includes(n.key)&&d.role==='support')&&!(['team-compare','workload','team-followups','team-ai'].includes(n.key)&&!isManagerRole(d.role))&&!(n.key==='coaching'&&d.role==='support')&&!(n.key==='referrals'&&!['admin','BDM','BDE'].includes(d.role))&&!(n.key==='referral-links'&&!(d.role==='admin'||isSalesRole(d.role)||d.role==='sales'))&&!(n.key==='volunteers'&&(d.role==='admin'||!canCreateVolunteers(d.role)))&&!(n.key==='recruitment'&&(d.role==='admin'||!canUseRecruitment(d.role))));
 const canAssign=isManagerRole(d.role);
 const canTransfer=Boolean(nextRoleOf(d.role))&&d.members.some(m=>m.active&&m.manager_id===d.userId&&m.role===nextRoleOf(d.role));
 const websiteLeads=visibleLeads.filter(l=>l.source!=='manual');
 const unassigned=d.leads.filter(isWaitingLead).length;
 const websiteLeadIds=new Set(d.leads.filter(isWebsiteLead).map(l=>l.id));
 const webRev=websiteRevenue(d.unassignedPayments,websiteLeadIds,d.today.slice(0,7));
 const assignSelect=(l:Data['leads'][number])=><select aria-label={`Assign ${l.title}`} className={`${input} mt-0 min-w-40`} value={l.owner_id??''} disabled={mutation.isPending} onChange={e=>run(()=>assign({data:{leadId:l.id,ownerId:e.target.value||null}}))}>{(d.role==='admin'||l.owner_id===null)&&<option value="" disabled={d.role!=='admin'}>Unassigned</option>}{(d.role==='admin'?owners:owners.filter(id=>id===d.userId||myDownline.includes(id)||id===l.owner_id)).map(id=><option key={id} value={id} disabled={d.role!=='admin'&&id!==d.userId&&!myDownline.includes(id)}>{name(id)}</option>)}</select>;
 const run=(fn:()=>Promise<unknown>)=>{setError('');mutation.mutate(fn);};
 // Moving to Lost asks the team for the reason first (saved as a note on the lead).
 const moveLead=(id:string,stage:typeof stages[number])=>{if(stage==='lost'){setLostAsk({id,reason:'',detail:''});return;}run(()=>move({data:{id,stage}}));};
 const ownerSelect=(defaultValue=d.userId)=><label className="block text-sm font-semibold">Assigned employee<select name="ownerId" className={input} defaultValue={defaultValue}>{owners.map(id=><option key={id} value={id}>{name(id)}</option>)}</select></label>;
 const field=(label:string,key:string,type='text',required=true,defaultValue='')=><label className="block text-sm font-semibold">{label}<input name={key} type={type} required={required} defaultValue={defaultValue} className={input}/></label>;
 const value=(f:FormData,k:string)=>String(f.get(k)??'');
 const number=(f:FormData,k:string)=>Number(value(f,k)||0);
 const tickets=d.tickets.filter(t=>ownerMatch(t.owner_id)&&(`${t.subject} ${t.ticket_code}`.toLowerCase().includes(search.toLowerCase())));

 const roleLabel=roleNames[d.role]??d.role;
 const navItem=(k:View)=>{const n=nav.find(n=>n.key===k)!;return {key:n.key,label:n.label,icon:n.icon};};
 const openMine=d.tasks.filter(t=>t.status==='open').length;
 const groups:ShellGroup[]=([
  {title:'Sales',items:[navItem('overview'),navItem('my-dashboard'),navItem('customer-forms'),{...navItem('my-day'),badge:d.tasks.filter(t=>t.owner_id===d.userId&&t.status==='open'&&t.due_date<=d.today).length},navItem('call-coach'),navItem('ai'),navItem('pipeline'),navItem('my-contacts'),navItem('reg-approvals'),navItem('client-accounts'),navItem('contacts'),navItem('manufacturers'),{...navItem('tasks'),badge:openMine},navItem('drop-offs'),navItem('dsr'),{...navItem('collections'),badge:d.collections.filter(c=>c.status==='unverified').length},navItem('refunds'),navItem('claims')]},
  {title:'Referrals',items:[navItem('referrals'),navItem('referral-links'),navItem('volunteers'),navItem('posters')]},
  {title:'Team',items:[navItem('my-teams'),navItem('my-bde'),navItem('team-compare'),navItem('workload'),navItem('recruitment'),{...navItem('coaching'),badge:d.coaching.filter(n=>n.employee_id===d.userId&&!n.acknowledged_at).length}]},
  {title:'Service',items:[{...navItem('support'),badge:d.tickets.filter(t=>t.status!=='resolved').length}]},
  {title:'Performance',items:[navItem('targets'),navItem('incentives'),navItem('pay'),navItem('sources')]},
  {title:'Management',items:[navItem('team'),{...navItem('inbox'),badge:d.role==='admin'?unassigned:0}]},
  ].map(g=>({...g,items:g.items.filter(i=>allowedNav.some(n=>n.key===i.key))})).filter(g=>g.items.length) as ShellGroup[]).concat(d.role==='admin'||isSalesRole(d.role)?[{title:'People management',items:[{key:'my-investors',label:'My Investors',icon:TrendingUp},{key:'my-mentors',label:'My Mentors',icon:GraduationCap},{key:'my-startups',label:'My Startups & Business',icon:Briefcase},{key:'my-jury',label:'My Jury',icon:Users}]},{title:'Relationship Management (RM)',items:rmItems.map(([key,label])=>({key,label,icon:GraduationCap}))},{title:'Investment Relationship Management',items:[...rmInvestmentItems,...rmOpsItems].map(([key,label])=>({key,label,icon:TrendingUp}))}]:[]).concat([{title:'My Work',items:workItems({manager:isManagerRole(d.role)})}]);
 // Overview figures: only records this account may see (own, team or all for admin), from the CRM itself.
 const today=new Date().toISOString().slice(0,10);const thisMonth=today.slice(0,7);
 // Revenue = total verified revenue (own + volunteer-sourced) in the month.
 const revenueOf=(ids:string[]|null,m:string)=>collectionTotals(d.collections,ids,undefined,m).verified+volRevenue(d,ids,m).revenue;
 const wonIn=(ids:(string|null)[]|null,m:string)=>d.leads.filter(l=>l.stage==='won'&&l.updated_at.startsWith(m)&&(!ids||ids.includes(l.owner_id)));
 const callsIn=(ids:string[]|null,m:string)=>d.activities.filter(a=>a.kind==='call'&&a.created_at.startsWith(m)&&(!ids||ids.includes(a.owner_id))).length;
 const targetSum=(ids:string[],m:string)=>d.targets.filter(t=>ids.includes(t.owner_id)&&t.month.startsWith(m)).reduce((n,t)=>({revenue:n.revenue+Number(t.revenue_target),wins:n.wins+t.wins_target,calls:n.calls+t.calls_target}),{revenue:0,wins:0,calls:0});
 const teamIds=d.role==='admin'?d.members.filter(m=>m.active).map(m=>m.user_id):owners;
 const showTeam=d.role==='admin'||myDownline.length>0;
 // Admin's company gauges also count verified payments on leads that have no employee yet.
 const companyExtra=(label:string)=>d.role==='admin'&&label==='Team'?unassignedTotals(d.unassignedPayments,undefined,thisMonth).verified:0;
 const gaugeSet=(ids:string[],label:string)=>{const t=targetSum(ids,thisMonth);const won=wonIn(ids,thisMonth);return [
  <TargetGauge key="v" title={`${label} verified revenue (incl. volunteer)`} achieved={collectionTotals(d.collections,ids,undefined,thisMonth).verified+volRevenue(d,ids,thisMonth).revenue+companyExtra(label)} target={t.revenue} format={money} onClick={()=>setView('collections')}/>,
  <TargetGauge key="r" title={`${label} revenue`} achieved={revenueOf(ids,thisMonth)+companyExtra(label)} target={t.revenue} format={money} onClick={()=>setView('targets')}/>,
  <TargetGauge key="w" title={`${label} won deals`} achieved={won.length} target={t.wins} onClick={()=>setView('targets')}/>,
  <TargetGauge key="c" title={`${label} calls`} achieved={callsIn(ids,thisMonth)} target={t.calls} onClick={()=>setView('targets')}/>,
 ];};
 const openLeads=d.leads.filter(l=>!['won','lost'].includes(l.stage));
 const revenueScope=d.role==='admin'||d.role==='support'?null:showTeam?teamIds:[d.userId];
 const waitingForms=d.pendingFormPayments.filter(p=>revenueScope===null||(p.owner_id!==null&&revenueScope.includes(p.owner_id)));
 const unverifiedRows=[...d.collections.filter(c=>c.status==='unverified'&&(!revenueScope||revenueScope.includes(c.owner_id))).map(c=>({key:c.id,lead_id:c.lead_id,owner_id:c.owner_id as string|null,amount:Number(c.amount),day:c.collected_on,reference:c.reference??'',status:'unverified',kind:'Sales collection'})),
  ...waitingForms.map(p=>({key:`f-${p.lead_id}-${p.reference}`,lead_id:p.lead_id as string|null,owner_id:p.owner_id,amount:p.amount,day:p.collected_on,reference:p.reference,status:'unverified',kind:'Form payment'}))];
 // Card clicks open the matching records.
 const leadText=(l:Data['leads'][number])=>{const c=cust(l.customer_id);return `${c?.full_name??''} ${c?.phone??''} ${c?.customer_code??''} ${l.title} ${sourceLabels[l.source]??l.source} ${name(l.owner_id)}`;};
 const leadList=(title:string,ls:Data['leads'])=>setDrill({title,head:['Received','Customer','Mobile','Form','Employee','Stage','Payment',''],rows:ls.map(l=>{const c=cust(l.customer_id);return {key:l.id,text:leadText(l),cells:[new Date(l.created_at).toLocaleDateString('en-IN'),<span className="font-semibold">{c?.full_name??l.title}</span>,c?.phone||'—',sourceLabels[l.source]??l.source,name(l.owner_id),stageLabels[l.stage as typeof stages[number]]??l.stage,payStateLabel[d.leadPay[l.id]??'none'],<Button variant="outline" size="sm" onClick={()=>{setDrill(null);setSelected(l.id);}}>Open</Button>]};})});
 type PayRow={key:string;lead_id:string|null;owner_id:string|null;amount:number;day:string;reference:string;status:string;kind:string};
 const payList=(title:string,rows:PayRow[])=>setDrill({title,head:['Date','Customer','Amount','Transaction ID','Type','Status','Employee'],rows:rows.map(r=>{const l=d.leads.find(x=>x.id===r.lead_id);const c=l?cust(l.customer_id):undefined;return {key:r.key,text:`${c?.full_name??''} ${c?.phone??''} ${r.reference} ${r.kind} ${name(r.owner_id)}`,cells:[r.day,c?.full_name??l?.title??'—',money(r.amount),r.reference||'—',r.kind,r.status==='verified'?'Verified':r.status==='rejected'?'Rejected':'Unverified',name(r.owner_id)]};})});
 const scopedPays=(status:string|null,from:string,to:string):PayRow[]=>[...d.collections.filter(c=>(!revenueScope||revenueScope.includes(c.owner_id))&&(status?c.status===status:c.status!=='rejected')&&inDayRange(c.collected_on,from,to)).map(c=>({key:c.id,lead_id:c.lead_id,owner_id:c.owner_id as string|null,amount:Number(c.amount),day:c.collected_on,reference:c.reference??'',status:c.status,kind:'Sales collection'})),
  ...(status==='verified'?[]:unverifiedRows.filter(r=>r.kind==='Form payment'&&inDayRange(r.day,from,to)))];
 const rangeOk=validRange(range.from,range.to);
 const rangeLeads=rangeOk?d.leads.filter(l=>inDayRange(indiaDay(l.created_at),range.from,range.to)):[];
 const rangeWon=rangeOk?d.leads.filter(l=>l.stage==='won'&&inDayRange(indiaDay(l.updated_at),range.from,range.to)):[];
 const rangeVerified=rangeOk?scopedPays('verified',range.from,range.to):[];const rangeUnverified=rangeOk?scopedPays('unverified',range.from,range.to):[];
 const volunteerMonth=volRevenue(d,revenueScope,d.today.slice(0,7));
 const todayLeads=d.leads.filter(l=>indiaDay(l.created_at)===d.today&&(!revenueScope||(l.owner_id!==null&&revenueScope.includes(l.owner_id))));
 const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',hour12:false}).format(new Date()));
 const greeting=hour<12?'Good morning':hour<17?'Good afternoon':'Good evening';
 const W:Record<DashWidgetKey,ReactNode>={
  'team-revenue':<>{canSeeDailySummary(d.role)&&<DailySummaryCard extra={[{label:'Today new leads',value:todayLeads.length,onClick:()=>leadList('Today new leads',todayLeads)},{label:'Today calls',value:d.activities.filter(a=>a.kind==='call'&&indiaDay(a.created_at)===d.today&&(!revenueScope||revenueScope.includes(a.owner_id))).length,note:'Logged calls'}]}/>}</>,
  'revenue':<>   <RevenuePeriods gridClass="grid-cols-2" rows={overviewRevenueRows(d.collections,d.volunteerRevenue,d.unassignedPayments,revenueScope===null,d.pendingFormPayments)} owners={revenueScope} today={d.today} onOpen={(label,from,to)=>payList(label,scopedPays(null,from,to))}/></>,
  'highlights':<>   <TeamHighlights title={showTeam?'My Team Highlights':'My Highlights'} input={{ids:revenueScope??Array.from(new Set([...d.members.map(m=>m.user_id),d.userId])),today:d.today,name:id=>name(id),collections:d.collections,leads:d.leads,activities:d.activities}}/></>,
  'salary-target':<>  {d.role!=='admin'&&d.role!=='support'&&<SalaryTargetTop d={d} onGo={v=>setView(v)}/>}</>,
  'custom-dates':<>  <section aria-label="Custom dates" className="dash-card space-y-3 p-4 sm:p-5"><div className="flex flex-wrap items-end gap-3"><h3 className="mr-auto text-base font-semibold">Custom dates</h3><label className="text-xs font-semibold">From<input type="date" aria-label="From date" value={range.from} max={range.to||d.today} onChange={e=>setRange(r=>({...r,from:e.target.value}))} className={`${input} w-40`}/></label><label className="text-xs font-semibold">To<input type="date" aria-label="To date" value={range.to} min={range.from} max={d.today} onChange={e=>setRange(r=>({...r,to:e.target.value}))} className={`${input} w-40`}/></label>{(range.from||range.to)&&<Button variant="ghost" size="sm" onClick={()=>setRange({from:'',to:''})}>Clear</Button>}</div>
   {!rangeOk?<p className="text-xs text-muted-foreground">{range.from&&range.to?'"From" must be on or before "To".':'Pick both dates to see revenue, leads, Won deals and payments for those days. Click a card to open its list.'}</p>:<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
    <KpiCard label="Verified revenue" value={money(rangeVerified.reduce((n,r)=>n+r.amount,0))} note={`${rangeVerified.length} payment${rangeVerified.length===1?'':'s'}`} icon={Wallet} tone="success" onClick={()=>payList(`Verified payments ${range.from} → ${range.to}`,rangeVerified)}/>
    <KpiCard label="Unverified payments" value={rangeUnverified.length} note={`${money(rangeUnverified.reduce((n,r)=>n+r.amount,0))} waiting for Accounts`} icon={AlertTriangle} tone="warning" onClick={()=>payList(`Unverified payments ${range.from} → ${range.to}`,rangeUnverified)}/>
    <KpiCard label="New leads" value={rangeLeads.length} icon={UserRoundPlus} onClick={()=>leadList(`New leads ${range.from} → ${range.to}`,rangeLeads)}/>
    <KpiCard label="Won deals" value={rangeWon.length} note="Won only after verified payment" icon={Trophy} tone="success" onClick={()=>leadList(`Won deals ${range.from} → ${range.to}`,rangeWon)}/>
   </div>}</section></>,
  'kpis':<>  <section aria-label="Sales overview" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
   <KpiCard label="Open pipeline" value={money(openLeads.reduce((n,l)=>n+l.amount,0))} note={`${openLeads.length} active lead${openLeads.length===1?'':'s'}`} icon={TrendingUp} onClick={()=>leadList('Open pipeline',openLeads)}/>
   <KpiCard label="Today new leads" value={d.leads.filter(l=>indiaDay(l.created_at)===d.today).length} icon={UserRoundPlus} onClick={()=>leadList('Today new leads',d.leads.filter(l=>indiaDay(l.created_at)===d.today))}/>
   <KpiCard label="Unverified transactions" value={unverifiedRows.length} note={`${money(unverifiedRows.reduce((n,c)=>n+c.amount,0))} waiting for Accounts`} icon={AlertTriangle} tone="warning" onClick={()=>payList('Unverified transactions',unverifiedRows)}/>
   <KpiCard label="Volunteer-sourced revenue" value={money(volunteerMonth.revenue)} note={`${volunteerMonth.forms} credited form${volunteerMonth.forms===1?'':'s'} this month`} icon={HeartHandshake}/>
   <KpiCard label="Leads not assigned" value={d.leads.filter(isWaitingLead).length} note={websiteLeadIds.size?`${websiteLeadIds.size} moved to Admin as Website leads`:undefined} icon={Inbox} onClick={()=>leadList('Leads not assigned',d.leads.filter(isWaitingLead))}/>
  </section></>,
  'support':<>  <OverviewSupport uid={d.userId} today={d.today} onDrill={setDrill}/></>,
  'targets':<>  <section><div className="mb-3 flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-base font-semibold">{showTeam?'Target performance':'My target performance'}</h3><p className="text-xs text-muted-foreground">{new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric'}).format(new Date())} · red below 25%, yellow 25–74%, green 75%+</p></div>
   {d.role!=='admin'&&<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{gaugeSet([d.userId],'My')}</div>}
   {showTeam&&<div className={`grid gap-4 sm:grid-cols-2 xl:grid-cols-4 ${d.role!=='admin'?'mt-4':''}`}>{gaugeSet(teamIds,'Team')}</div>}
   <p className="mt-2 text-xs text-muted-foreground">Revenue = total verified revenue (every verified payment, incl. volunteer). Won deals count leads moved to Won this month; calls count logged call activities. Meters stay empty until a monthly target is set.</p>
  </section></>,
  'volunteers':<>  <OverviewVolunteers d={d} onDrill={setDrill}/></>,
  'forms':<>  <OverviewForms d={d} onOpen={()=>setView('inbox')} onLeads={leadList}/></>,
  'charts':<>  <OverviewCharts revenueRows={overviewRevenueRows(d.collections,d.volunteerRevenue,d.unassignedPayments,revenueScope===null,d.pendingFormPayments)} collections={d.collections.map(c=>({lead_id:c.lead_id,amount:c.amount,status:c.status,collected_on:c.collected_on,owner_id:c.owner_id}))} leads={d.leads} owners={revenueScope} today={d.today} name={id=>name(id)} showPeople={showTeam||d.role==='support'}/></>,
  'leaderboard':<>  {d.role!=='support'&&<SalesLeaderboard me={d.userId}/>}
  {roleBoardFor(d.role)&&<RoleLeaderboard me={d.userId} role={d.role}/>}</>,
  'pipeline':<>  {d.role!=='support'&&<section className="dash-card p-4 sm:p-5"><div className="flex items-center justify-between"><h3 className="text-base font-semibold">Sales pipeline</h3><Button variant="ghost" size="sm" onClick={()=>setView('pipeline')}>Open board<ArrowRight className="size-4"/></Button></div>
   <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">{stages.map((st,i)=>{const ls=d.leads.filter(l=>l.stage===st);const share=d.leads.length?Math.round(ls.length/d.leads.length*100):0;return <button key={st} type="button" onClick={()=>setView('pipeline')} className="relative rounded-lg border border-border bg-surface p-3 text-left transition-colors hover:border-primary/40"><p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"><span className="flex size-4 items-center justify-center rounded-full bg-card text-[9px]">{i+1}</span>{stageLabels[st]}</p><p className="mt-2 text-xl font-bold tabular-nums">{ls.length}</p><p className="text-xs text-muted-foreground tabular-nums">{money(ls.reduce((n,l)=>n+l.amount,0))} · {share}%</p></button>;})}</div>
  </section>}</>,
  'quick-actions':<>  <div className="flex flex-wrap gap-2">{d.role!=='support'&&<Button onClick={()=>setModal('lead')}><Plus className="size-4"/>Add lead</Button>}<Button variant="outline" onClick={()=>setModal('task')}><Plus className="size-4"/>Create follow-up</Button>{d.role!=='sales'&&d.role!=='BDE'&&<Button variant="outline" onClick={()=>setModal('ticket')}><Plus className="size-4"/>New support ticket</Button>}{d.role==='admin'&&<Button variant="outline" onClick={()=>{setTargetOwner('');setModal('target');}}><Target className="size-4"/>Set target</Button>}{canTransfer&&<Button variant="outline" onClick={()=>setView('targets')}><Target className="size-4"/>Transfer target</Button>}</div></>,
  'tasks-activity':<>  <div className="grid gap-6 xl:grid-cols-2">
   <section className="dash-card p-4 sm:p-5"><h3 className="text-base font-semibold">Upcoming tasks</h3><div className="mt-3 divide-y divide-border">{d.tasks.filter(t=>t.status==='open').slice(0,8).map(t=><div key={t.id} className="flex items-start justify-between gap-3 py-3"><div><p className="text-sm font-medium">{t.title}</p><p className="mt-0.5 text-xs text-muted-foreground">{name(t.owner_id)} · due {t.due_date}{t.due_date<today?' · overdue':''}</p></div><span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${t.priority==='urgent'?'bg-destructive/10 text-destructive':t.priority==='high'?'bg-accent text-accent-foreground':'bg-muted text-muted-foreground'}`}>{t.priority}</span></div>)}{!d.tasks.some(t=>t.status==='open')&&<Empty text="No upcoming tasks"/>}</div></section>
   <section className="dash-card p-4 sm:p-5"><h3 className="text-base font-semibold">Recent activity</h3><ol className="mt-3 space-y-0">{d.activities.slice(0,8).map(a=><li key={a.id} className="relative border-l border-border py-2.5 pl-5"><span className="absolute top-4 -left-[5px] size-2.5 rounded-full border-2 border-card bg-primary"/><p className="text-sm">{a.body}</p><p className="mt-0.5 text-xs text-muted-foreground">{a.kind} · {name(a.owner_id)} · {new Date(a.created_at).toLocaleString('en-IN')}</p></li>)}</ol>{!d.activities.length&&<Empty text="No activity yet"/>}</section>
  </div></>
 };
 const overview=<div className="space-y-6">
  <div className="flex flex-wrap items-center justify-between gap-4"><div><h2 className="text-2xl font-semibold sm:text-[26px]">{greeting}, {name(d.userId).split(' ')[0]}</h2><p className="mt-1 text-sm text-muted-foreground">{showTeam?'Here is how your team is doing this month.':'Here is your sales performance overview.'}</p></div>{d.role==='admin'&&unassigned>0&&<button type="button" onClick={()=>{setView('inbox');setOwner('__none');}} aria-label={`${unassigned} website lead${unassigned===1?'':'s'} waiting for an employee — assign now`} title={`${unassigned} website lead${unassigned===1?'':'s'} waiting for an employee`} className="relative inline-flex size-11 items-center justify-center rounded-full border border-primary/30 bg-accent text-accent-foreground hover:border-primary"><Inbox className="size-5"/><span className="dash-nav-badge absolute -right-1 -top-1">{unassigned}</span></button>}</div>
  <OverviewTrio>{canSeeDailySummary(d.role)&&W['team-revenue']}{W['revenue']}{W['highlights']}</OverviewTrio>
   {W['salary-target']}
   {W['custom-dates']}
   {W['kpis']}
   {W['support']}
   {W['targets']}
   {W['volunteers']}
   {W['forms']}
   {W['charts']}
   {W['leaderboard']}
   {W['pipeline']}
   {W['quick-actions']}
   {W['tasks-activity']}
 </div>;
  return <>
  <DashboardShell workspace="Employee CRM" groups={groups} active={view} onSelect={k=>{setView(k as View);setSearch('');setCoachLead(null);}} user={{name:name(d.userId),detail:roleLabel}} onSignOut={()=>void logout()}
   actions={<><Button variant="outline" size="icon" aria-label="Refresh CRM" onClick={()=>void query.refetch()}><RefreshCw className={`size-4 ${query.isFetching?'animate-spin':''}`}/></Button>{d.role!=='support'&&<Button size="sm" onClick={()=>setModal('lead')} className="hidden sm:inline-flex"><Plus className="size-4"/>Add lead</Button>}</>}>
    {error&&<p role="alert" className="mb-4 rounded-md border border-destructive bg-destructive/10 p-3 text-sm">{error}</p>}
    {isSalesRole(d.role)&&<ZeroNudge d={d} ids={payIds} onGo={v=>setView(v)}/>}
    {isWorkKey(view)&&<WorkView k={view} uid={d.userId}/>}
    {!['overview','my-dashboard','manufacturers','ai','incentives','pay','my-bde','my-teams','my-day','call-coach','dsr','sources','refunds','team-compare','workload','coaching','recruitment','claims','my-investors','my-mentors','my-startups','my-jury'].includes(view)&&!isWorkKey(view)&&<div className="mb-6 flex flex-wrap items-center justify-between gap-3"><div className="flex min-w-0 flex-1 flex-wrap gap-2"><label className="relative min-w-48 max-w-sm flex-1"><Search className="absolute top-3 left-3 size-4 text-muted-foreground"/><input aria-label="Search CRM" value={search} onChange={e=>setSearch(e.target.value)} className={`${input} mt-0 pl-9`} placeholder="Search records…"/></label>{(d.role==='admin'||isManagerRole(d.role))&&<select aria-label="Employee filter" className={`${input} mt-0 w-auto`} value={owner} onChange={e=>setOwner(e.target.value)}><option value="">All accessible employees</option>{d.role==='admin'&&<><option value="__none">Unassigned (waiting)</option><option value="__website">Website leads (Administrator)</option></>}{owners.map(id=><option key={id} value={id}>{name(id)}</option>)}</select>}</div>
      {view==='pipeline'&&<Button onClick={()=>setModal('lead')}><Plus className="size-4"/>New lead</Button>}{view==='tasks'&&<Button onClick={()=>setModal('task')}><Plus className="size-4"/>New task</Button>}{view==='support'&&d.role!=='sales'&&d.role!=='BDE'&&<Button onClick={()=>setModal('ticket')}><Plus className="size-4"/>New ticket</Button>}{view==='team'&&d.role==='admin'&&<Button onClick={()=>setModal('member')}><UserPlus className="size-4"/>Onboard employee</Button>}{view==='team'&&canAddEmployees(d.role)&&<Button onClick={()=>setAddMember(true)}><UserPlus className="size-4"/>Add team member</Button>}{view==='targets'&&d.role==='admin'&&<Button onClick={()=>{setTargetOwner('');setModal('target');}}><Plus className="size-4"/>Set target</Button>}
    </div>}
    {view==='overview'&&overview}
    {view==='my-dashboard'&&<CustomDashboard uid={d.userId} allowed={widgetsForRole(d.role,canSeeDailySummary(d.role))} widgets={W} layout={layout.data??null} onSaved={()=>void layout.refetch()}/>}
    {view==='collections'&&<CollectionsPanel d={d} name={name} owners={owners} ownerFilter={owner==='__none'?'':owner}/>}
    {view==='incentives'&&<div className="space-y-6"><IncentivePanel d={d} name={name}/>{['BDE','BDM'].includes(d.role)&&<IncentiveCalculator d={d}/>}</div>}
    {view==='pay'&&<DailyWagePanel d={d} name={name} ids={payIds}/>}
    {view==='my-day'&&<MyDayPanel d={d} name={name} onOpenLead={setSelected} onGo={v=>setView(v as View)}/>}
    {view==='manufacturers'&&<ManufacturersPanel/>}
    {view==='volunteers'&&<div className="space-y-3"><p className="text-sm text-muted-foreground">Create volunteers and track their referrals here. Every volunteer you create stays yours; it is also open as its own dashboard at <Link to="/my-volunteers" className="font-semibold text-foreground underline">My Volunteers</Link>.</p><TeamWorkspace role="employee" demo={false} uid={d.userId}/></div>}
    {(d.role==='admin'||isSalesRole(d.role))&&(['my-investors','my-mentors','my-startups','my-jury'] as string[]).includes(view)&&<PeopleWorkspace key={view} kind={view==='my-investors'?'investors':view==='my-mentors'?'mentors':view==='my-startups'?'startups':'jury'} uid={d.userId} admin={d.role==='admin'}/>}
    {view.startsWith('rm-')&&<MentorStaffDesk uid={d.userId} section={view}/>}
    {view.startsWith('ir-')&&(rmOpsItems.some(([k])=>k===view)?<RmOperationsDesk uid={d.userId} section={view} isAdmin={d.role==='admin'}/>:<InvestmentStaffDesk uid={d.userId} section={view}/>)}
    {view==='reg-approvals'&&<RegistrationApprovals intro="Volunteer, Mentor, Investor, Startup and Business registrations assigned to you. Approve a registration, then click Generate Now to create their User ID & Password." />}
    {view==='client-accounts'&&<ClientAccounts userId={d.userId}/>}
    {view==='my-contacts'&&<MyContacts userId={d.userId} leads={d.leads} customers={d.customers}/>}
    {view==='posters'&&<BrandedPosters/>}{view==='referrals'&&<CrmReferralsPanel tab="referrals"/>}{view==='referral-links'&&<div className="space-y-6"><NamedReferralLinks canCreate={d.role!=='admin'} admin={d.role==='admin'}/>{['admin','BDM','BDE'].includes(d.role)&&<CrmReferralsPanel tab="links"/>}</div>}
    {view==='customer-forms'&&<CustomerForms code={d.profiles.find(p=>p.user_id===d.userId)?.employee_code??''}/>}
    {view==='call-coach'&&<CallCoachPanel key={coachLead??''} d={d} initialLeadId={coachLead}/>}
    {view==='dsr'&&<DailyReportPanel d={d} name={name}/>}
    {view==='sources'&&<LeadSourcesPanel d={d}/>}
    {view==='refunds'&&<RefundPanel d={d} name={name}/>}
    {view==='claims'&&<LeadClaimsPanel userId={d.userId} name={name}/>}
    {view==='team-ai'&&<TeamInsightsPanel today={d.today}/>}{view==='team-followups'&&<TeamFollowUpsPanel d={d} name={name} onOpenLead={setSelected}/>}{view==='team-compare'&&<TeamComparePanel d={d} name={name}/>}
    {view==='workload'&&<WorkloadPanel d={d} name={name}/>}
    {view==='recruitment'&&<RecruitmentSuite/>}
    {view==='team'&&(canAddEmployees(d.role)||d.role==='admin')&&<div className="mb-6"><PendingSalesMembers canDecide={d.role==='admin'}/></div>}
    {view==='coaching'&&<CoachingPanel d={d} name={name}/>}
    {view==='my-teams'&&<MyTeamsPanel d={d} name={name} onOpen={(id,v)=>{setOwner(id);setView(v);}} onSetTarget={id=>{if(d.role==='admin'){setTargetOwner(id);setModal('target');}else setView('targets');}}/>}
    {view==='my-bde'&&<MyBdePanel d={d} name={name} onOpen={(id,v)=>{setOwner(id);setView(v);}}/>}
    {view==='pipeline'&&<CrmPipeline leads={visibleLeads} customerName={id=>cust(id)?.full_name??'Customer'} customerPhone={id=>cust(id)?.phone??''} coordinatorName={id=>d.coordinators[id]?.name??''} onOpen={setSelected} onMove={moveLead} lostReason={id=>lostReasonOf(d.activities,id)} busy={mutation.isPending} fresh={leadsNew} payState={id=>d.leadPay[id]??'none'} verifiedRevenue={id=>d.collections.reduce((n,c)=>c.lead_id===id&&c.status==='verified'?n+Number(c.amount):n,0)} hasActivity={id=>d.activities.some(a=>a.lead_id===id)} txnOf={txnOf}/>}
    {view==='contacts'&&<DataTable headers={['Customer ID','Customer','Contact','Company','Acknowledgement','Owner','']} rows={d.customers.filter(c=>`${c.full_name} ${c.customer_code} ${c.acknowledgement}`.toLowerCase().includes(search.toLowerCase())&&ownerMatch(c.owner_id)).map(c=>[c.customer_code,<button type="button" className="text-left font-semibold hover:text-primary" onClick={()=>setCustomer360(c.id)}>{c.full_name}</button>,<span>{c.email}<br/>{c.phone}</span>,c.company||'—',c.acknowledgement||'—',name(c.owner_id),<Button variant="outline" size="sm" onClick={()=>setCustomer360(c.id)}>360° view</Button>])}/>}
    {view==='drop-offs'&&<PaymentDropoffs/>}
    {view==='tasks'&&<DataTable headers={['Task','Employee','Due date','Priority','Status','']} rows={d.tasks.filter(t=>ownerMatch(t.owner_id)&&t.title.toLowerCase().includes(search.toLowerCase())).map(t=>[t.title,name(t.owner_id),t.due_date,t.priority,t.status,<Button variant="outline" size="sm" disabled={mutation.isPending} onClick={()=>run(()=>action({data:{kind:'task_status',data:{id:t.id,status:t.status==='done'?'open':'done'}}}))}><Check className="size-3"/>{t.status==='done'?'Reopen':'Complete'}</Button>])}/>}
    {view==='support'&&<>
     <form className="mb-6 flex flex-wrap gap-2 border-b border-border pb-6" onSubmit={e=>{e.preventDefault();run(async()=>{const rows=await lookup({data:{reference:lookupValue}});setLookupRows(Array.isArray(rows)?rows as Record<string,unknown>[]:[]);});}}><input aria-label="Customer ID or acknowledgement" className={`${input} mt-0 max-w-sm`} placeholder="Customer ID or acknowledgement number" required minLength={6} value={lookupValue} onChange={e=>setLookupValue(e.target.value)}/><Button type="submit" variant="outline" disabled={mutation.isPending}><Search className="size-4"/>Find customer</Button></form>
     {lookupRows.map((r,i)=><dl key={i} className="mb-6 grid gap-3 border-l-2 border-primary pl-4 sm:grid-cols-3">{Object.entries(r).filter(([k])=>k!=='id').map(([k,v])=><div key={k}><dt className="text-[10px] uppercase text-muted-foreground">{k.replaceAll('_',' ')}</dt><dd className="mt-1 break-words text-sm">{String(v??'—')}</dd></div>)}</dl>)}
     <NewRecordsBar what="tickets" count={ticketsNew.count(tickets.map(t=>({id:t.id,createdAt:t.created_at})))} onSeeAll={ticketsNew.seeAll}/><DataTable headers={['Ticket','Subject','Customer','Employee','Priority','Status']} newRows={tickets.map(t=>ticketsNew.isNew(t.id,t.created_at))} rows={tickets.map(t=>[<span>{ticketsNew.isNew(t.id,t.created_at)&&<NewRecordTag className="mr-1.5"/>}{t.ticket_code}</span>,<div><p className="font-semibold">{t.subject}</p><p className="mt-1 max-w-64 whitespace-pre-wrap text-xs text-muted-foreground">{t.description}</p></div>,cust(t.customer_id)?.full_name??'Customer',name(t.owner_id),t.priority,<select aria-label={`Status ${t.ticket_code}`} className={input} value={t.status} onChange={e=>run(()=>action({data:{kind:'ticket_status',data:{id:t.id,status:e.target.value as 'open'|'in_progress'|'resolved'}}}))}><option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option></select>])}/>
    </>}
    {view==='targets'&&<>{canTransfer&&<div className="mb-6"><TargetTransferPanel d={d} name={name} month={chosenMonth}/></div>}<label className="mb-6 block max-w-xs text-sm font-semibold">Report month<input type="month" className={input} value={chosenMonth} onChange={e=>setMonth(e.target.value)}/></label>{showTeam&&!owner&&<div className="mb-4 max-w-xs"><TargetGauge title="Team revenue" achieved={revenueOf(teamIds,chosenMonth)} target={targetSum(teamIds,chosenMonth).revenue} format={money}/></div>}<div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">{owners.filter(id=>!owner||id===owner).map(id=><TargetGauge key={id} compact title={name(id)} achieved={revenueOf([id],chosenMonth)} target={targetSum([id],chosenMonth).revenue} format={money}/>)}</div><DataTable headers={['Employee','Revenue','Wins','Calls','Tasks done / pending','Achievement']} rows={owners.filter(id=>!owner||id===owner).map(id=>{const t=d.targets.find(t=>t.owner_id===id&&t.month.startsWith(chosenMonth));const wins=monthly.filter(l=>l.owner_id===id&&l.stage==='won');const revenue=revenueOf([id],chosenMonth);const calls=d.activities.filter(a=>a.owner_id===id&&a.kind==='call'&&a.created_at.startsWith(chosenMonth)).length;const tasks=d.tasks.filter(t=>t.owner_id===id&&t.due_date.startsWith(chosenMonth));return [name(id),`${money(revenue)} / ${t?money(t.revenue_target):'Not set'}`,`${wins.length} / ${t?.wins_target??'—'}`,`${calls} / ${t?.calls_target??'—'}`,`${tasks.filter(t=>t.status==='done').length} / ${tasks.filter(t=>t.status==='open').length}`,(()=>{const g=gaugeReading(revenue,Number(t?.revenue_target??0));return g.set?<span className="font-semibold tabular-nums" style={{color:`var(--dash-${g.zone==='green'?'success':g.zone==='yellow'?'warning':'danger'})`}}>{g.percent}% · {g.status}</span>:<span className="text-xs text-muted-foreground">Target not set</span>;})()];})}/><p className="mt-4 text-xs text-muted-foreground">Revenue and wins use deals moved to Won this month. Calls use logged call activities. Unset targets are not invented.</p><Button variant="outline" className="mt-5" onClick={()=>{const rows=[['Employee','Revenue (verified revenue)','Wins'],...owners.map(id=>[name(id),revenueOf([id],chosenMonth),monthly.filter(l=>l.owner_id===id&&l.stage==='won').length])];const csv=rows.map(r=>r.map(v=>csvCell(v)).join(',')).join('\n');const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv'}));const a=document.createElement('a');a.href=url;a.download=`crm-report-${chosenMonth}.csv`;a.click();URL.revokeObjectURL(url);}}><Download className="size-4"/>Export report</Button></>}
    {view==='team'&&<DataTable headers={['Employee','Designation','Role','Manager','Joining date','Access']} rows={d.members.map(m=>{const p=d.profiles.find(p=>p.user_id===m.user_id);return [<div><p className="font-bold">{p?.full_name??m.user_id}</p><p className="mt-1 text-xs text-muted-foreground">{p?.employee_code}</p></div>,p?.designation??'—',m.role,m.manager_id?name(m.manager_id):'—',p?.joining_date??'—',isPendingMember(m)?'Waiting for verification':m.active?'Active':'Inactive'];})}/>}
    {view==='ai'&&canUseEnquiryAssistant(d.role)&&<CrmEnquiryAssistant/>}
    {view==='inbox'&&<><p className="mb-4 text-sm text-muted-foreground">Every Sales form becomes a lead automatically. A referral code sends it to that employee. Otherwise only Our Services enquiries go to active BDEs one by one (Administrator can switch this off in Global settings → CRM); other leads stay Unassigned for 7 days so the team can claim them, then move to Administrator as Website leads. Contact messages go to Support, volunteer applications to HR and Foundation partnerships to Marketing. Bank and Aadhaar details are never copied.</p>{d.role==='admin'&&<div className="dash-card mb-4 flex flex-wrap items-center gap-x-6 gap-y-1 p-4"><div><p className="text-xs font-semibold uppercase text-muted-foreground">Website revenue · this month</p><p className="text-2xl font-semibold tabular-nums">{new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(webRev.amount)}</p></div><p className="text-xs text-muted-foreground">{webRev.count} verified payment{webRev.count===1?'':'s'} on {websiteLeadIds.size} Website lead{websiteLeadIds.size===1?'':'s'} (not claimed within 7 days). <button type="button" className="underline" onClick={()=>setOwner('__website')}>Show them</button></p></div>}<NewRecordsBar what="leads" count={leadsNew.count(websiteLeads.map(l=>({id:l.id,createdAt:l.created_at})))} onSeeAll={leadsNew.seeAll}/><DataTable headers={['Received','Form','Customer','Code entered','Assigned to','Stage','']} newRows={websiteLeads.map(l=>leadsNew.isNew(l.id,l.created_at))} rows={websiteLeads.map(l=>[<span>{leadsNew.isNew(l.id,l.created_at)&&<NewRecordTag className="mr-1.5"/>}{new Date(l.created_at).toLocaleString('en-IN')}</span>,sourceLabels[l.source]??l.source,<div><p className="font-semibold">{cust(l.customer_id)?.full_name??'Customer'}</p><p className="mt-1 text-xs text-muted-foreground">{cust(l.customer_id)?.acknowledgement??cust(l.customer_id)?.customer_code}</p></div>,l.referral_code?<span>{l.referral_code}{!l.owner_id&&<span className="block text-xs text-destructive">No matching employee</span>}</span>:'—',canAssign?assignSelect(l):name(l.owner_id),stageLabels[l.stage as typeof stages[number]]??l.stage,<Button variant="outline" size="sm" onClick={()=>setSelected(l.id)}>Open</Button>])}/></>}
  </DashboardShell>
  {canAddEmployees(d.role)&&<AddTeamMemberDialog open={addMember} onClose={()=>setAddMember(false)} myRole={d.role} me={d.userId} members={d.members} name={name} rawRules={d.salaryRules as Record<string,unknown>|null}/>}
  <Dialog open={Boolean(modal)} onOpenChange={open=>{if(!open)setModal(null);}}><DialogContent className="dash-shell max-h-[90vh] overflow-y-auto bg-background text-foreground sm:max-w-xl"><DialogHeader><DialogTitle>{modal==='member'?'Onboard employee':modal==='target'?'Set monthly target':`New ${modal??'record'}`}</DialogTitle></DialogHeader><form key={modal} className="grid gap-4 sm:grid-cols-2" onSubmit={e=>{
   e.preventDefault();const f=new FormData(e.currentTarget);
   if(modal==='lead')run(()=>createLead({data:{title:value(f,'title'),fullName:value(f,'fullName'),email:value(f,'email'),phone:value(f,'phone'),company:value(f,'company'),amount:number(f,'amount'),ownerId:value(f,'ownerId'),...(value(f,'followUp')?{followUp:value(f,'followUp')}:{})}}));
   if(modal==='task')run(()=>action({data:{kind:'task',data:{title:value(f,'title'),ownerId:value(f,'ownerId'),dueDate:value(f,'dueDate'),priority:value(f,'priority') as 'normal'|'high'|'urgent'}}}));
   if(modal==='ticket')run(()=>action({data:{kind:'ticket',data:{subject:value(f,'subject'),description:value(f,'description'),customerId:value(f,'customerId'),ownerId:value(f,'ownerId'),priority:value(f,'priority') as 'normal'|'high'|'urgent'}}}));
   if(modal==='target'){const salaryTarget=companyTargetOf(d,value(f,'ownerId'));if(belowSalaryTarget(number(f,'revenue'),salaryTarget)&&!window.confirm(`Warning: ${money(number(f,'revenue'))} is below this person's salary-based target of ${money(salaryTarget)}. Their salary will not be justified by this target. Save anyway?`))return;run(()=>action({data:{kind:'target',data:{ownerId:value(f,'ownerId'),month:value(f,'month')+'-01',revenue:number(f,'revenue'),wins:number(f,'wins'),calls:number(f,'calls'),reason:value(f,'reason')}}}));}
   if(modal==='member')run(()=>saveMember({data:{email:value(f,'email'),fullName:value(f,'fullName'),employeeCode:value(f,'employeeCode'),phone:value(f,'phone'),designation:value(f,'designation'),photoUrl:value(f,'photoUrl'),joiningDate:value(f,'joiningDate'),role:value(f,'role') as typeof crmRoles[number],active:value(f,'active')==='true',...(value(f,'managerId')?{managerId:value(f,'managerId')}:{}),...(value(f,'monthlySalary')?{monthlySalary:number(f,'monthlySalary')}:{}),setup:memberSetup}}).then(r=>{setMemberSetup({verify:true});return r;}));
  }}>
   {modal==='lead'&&<>{field('Lead title','title')}{field('Customer name','fullName')}{field('Email','email','email',false)}{field('Phone','phone','tel',false)}{field('Company','company','text',false)}{field('Deal value (₹)','amount','number',false)}{ownerSelect()}{field('Next follow-up','followUp','date',false)}</>}
   {modal==='task'&&<>{field('Task title','title')}{ownerSelect()}{field('Due date','dueDate','date')}<Priority/></>}
   {modal==='ticket'&&<>{field('Subject','subject')}<label className="text-sm font-semibold">Customer<select name="customerId" required className={input}>{d.customers.map(c=><option key={c.id} value={c.id}>{c.full_name} · {c.customer_code}</option>)}</select></label>{ownerSelect()}<Priority/><label className="text-sm font-semibold sm:col-span-2">Description<textarea name="description" maxLength={3000} className={`${input} h-24 py-2`}/></label></>}
   {modal==='target'&&<TargetFields d={d} name={name} owners={owners} initialOwner={targetOwner||d.userId} month={chosenMonth}/>}{modal==='target'&&<>{field('Month','month','month',true,chosenMonth)}{field('Won deals target','wins','number')}{field('Calls target','calls','number')}<label className="block text-sm font-medium sm:col-span-2">Reason for change (required when revising after joining)<textarea name="reason" maxLength={500} className="mt-1 min-h-20 w-full rounded-md border border-border bg-background px-3 py-2 text-sm" placeholder="e.g. Territory expanded from 1 to 3 districts"/></label><p className="text-xs text-muted-foreground sm:col-span-2">Targets are set automatically every month from salary (round figure). Administrator can raise or lower them; lowering below the salary figure shows a warning. Seniors pass on part of their own target with "Transfer target". A manager's team target is their own target plus every target in their team. Old and new values, reason and your name are saved in the target history.</p></>}
   {modal==='member'&&<>{field('Email','email','email')}{field('Full name','fullName')}{field('Employee code (blank = automatic)','employeeCode','text',false)}{field('Designation','designation')}{field('Phone','phone','tel',false)}{field('Photo URL','photoUrl','url',false)}{field('Joining date','joiningDate','date')}<MemberSalaryField key={`salary-${memberRole}`} role={memberRole} rawRules={d.salaryRules as Record<string,unknown>|null} showFormula={d.role==='admin'} className="sm:col-span-2"/><label className="text-sm font-semibold">Role<select name="role" className={input} value={memberRole} onChange={e=>setMemberRole(e.target.value)}>{crmRoles.map(r=><option key={r} value={r}>{r} — {roleNames[r]}</option>)}</select></label><label className="text-sm font-semibold">Reports to {seniorRoleOf(memberRole)?`(${seniorRoleOf(memberRole)})`:''}<select key={memberRole} name="managerId" className={input} disabled={!seniorRoleOf(memberRole)}><option value="">{seniorRoleOf(memberRole)?'No manager yet':'Admin (SSM is the top level)'}</option>{d.members.filter(m=>m.role===seniorRoleOf(memberRole)&&m.active).map(m=><option key={m.user_id} value={m.user_id}>{name(m.user_id)}</option>)}</select></label><label className="text-sm font-semibold">Access<select name="active" className={input}><option value="true">Active</option><option value="false">Inactive</option></select></label><LoginSetupFields value={memberSetup} onChange={setMemberSetup} idPrefix="crm-member" className="sm:col-span-2" /></>}
   <Button type="submit" disabled={mutation.isPending} className="sm:col-span-2">{mutation.isPending?'Saving…':'Save'}</Button>{error&&<p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
  </form></DialogContent></Dialog>
  <MetricListDialog list={drill} onClose={()=>setDrill(null)}/>
  <Dialog open={Boolean(lostAsk)} onOpenChange={o=>{if(!o)setLostAsk(null);}}><DialogContent className="dash-shell bg-background text-foreground sm:max-w-md"><DialogHeader><DialogTitle>Why was this lead lost?</DialogTitle></DialogHeader>{lostAsk&&<form className="space-y-3" onSubmit={e=>{e.preventDefault();const a=lostAsk;run(async()=>{await move({data:{id:a.id,stage:'lost'}});await action({data:{kind:'activity',data:{leadId:a.id,kind:'note',body:lostReasonNote(a.reason,a.detail)}}});setLostAsk(null);});}}>
   <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Lost reason">{LOST_REASONS.map(r=><label key={r} className={`flex items-center gap-2 rounded-md border p-2 text-sm ${lostAsk.reason===r?'border-primary':'border-border'}`}><input type="radio" name="lost-reason" required checked={lostAsk.reason===r} onChange={()=>setLostAsk({...lostAsk,reason:r})}/>{r}</label>)}</div>
   <label className="block text-sm font-semibold">Details {lostAsk.reason==='Other'?'(required)':'(optional)'}<textarea className={`${input} h-20 py-2`} maxLength={500} required={lostAsk.reason==='Other'} value={lostAsk.detail} onChange={e=>setLostAsk({...lostAsk,detail:e.target.value})} placeholder="e.g. wants to join next year"/></label>
   <div className="flex gap-2"><Button type="submit" disabled={mutation.isPending||!lostAsk.reason}>{mutation.isPending?'Saving…':'Move to Lost'}</Button><Button type="button" variant="outline" onClick={()=>setLostAsk(null)}>Cancel</Button></div>
  </form>}</DialogContent></Dialog>
  <Customer360 d={d} customerId={customer360} name={name} onClose={()=>setCustomer360(null)} onOpenLead={setSelected}/>
  <Dialog open={Boolean(lead)} onOpenChange={open=>{if(!open)setSelected(null);}}><DialogContent className="dash-shell max-h-[90vh] overflow-y-auto bg-background text-foreground sm:max-w-2xl"><DialogHeader><DialogTitle>{lead?.title}</DialogTitle></DialogHeader>{lead&&<><p className="text-sm">{customer?.full_name} · {money(lead.amount)} · {name(lead.owner_id)}</p><p className="text-xs text-muted-foreground">{customer?.email} · {customer?.phone} · {customer?.customer_code}</p><div className="flex flex-wrap gap-2">{customer&&d.role!=='support'&&<CallButton leadId={lead.id} phone={customer.phone} customer={customer.full_name}/>}{customer&&<Button variant="outline" size="sm" className="w-fit" onClick={()=>{setSelected(null);setCustomer360(customer.id);}}>Customer 360° view</Button>}{d.role!=='support'&&<Button variant="outline" size="sm" className="w-fit" onClick={()=>{setCoachLead(lead.id);setSelected(null);setView('call-coach');}}><Lightbulb className="size-4"/>AI next step from call notes</Button>}{d.role==='admin'&&<Button variant="destructive" size="sm" className="w-fit" disabled={mutation.isPending} onClick={()=>{if(!window.confirm(`Delete the lead "${lead.title}" for ${customer?.full_name??'this applicant'}? This cannot be undone.`))return;const reason=window.prompt('Reason (optional, saved in the log)')??'';run(async()=>{await removeLead({data:{leadId:lead.id,reason}});setSelected(null);});}}><Trash2 className="size-4"/>Delete lead</Button>}</div>{d.assignments.some(x=>x.lead_id===lead.id)&&<p className="text-xs text-muted-foreground">Reassigned {d.assignments.filter(x=>x.lead_id===lead.id).length}×, last: {name(d.assignments.find(x=>x.lead_id===lead.id)!.from_owner)} → {name(d.assignments.find(x=>x.lead_id===lead.id)!.to_owner)}{d.assignments.find(x=>x.lead_id===lead.id)!.reason?` (${d.assignments.find(x=>x.lead_id===lead.id)!.reason})`:''}</p>}<LeadSummaryPanel leadId={lead.id} ai={leadAi.get(lead.id)}/><LeadTransactions collections={d.collections} formTransactions={d.formTransactions} leadId={lead.id} ownerId={lead.owner_id} role={d.role} owners={owners} name={name} busy={mutation.isPending} onAdd={run}/><p className="text-xs text-muted-foreground">Source: {sourceLabels[lead.source]??lead.source}{lead.referral_code?` · Code entered: ${lead.referral_code}`:''}</p>{lead.source==='education'&&<CrmAckPdf leadId={lead.id}/>}{(d.leadPay[lead.id]??'none')==='none'&&formKeyForLead(lead.source)&&<FormLinkBox formKey={formKeyForLead(lead.source)!} code={d.profiles.find(p=>p.user_id===d.userId)?.employee_code??''} name={customer?.full_name??''}/>}{lead.source==='education'&&d.role!=='support'&&<BackdateForm leadId={lead.id}/>}<SupportHandoff d={d} leadId={lead.id} stage={lead.stage} note={handoffNote} setNote={setHandoffNote} busy={mutation.isPending} onForward={()=>run(async()=>{const r=await forward({data:{leadId:lead.id,note:handoffNote}});setHandoffNote('');window.alert(`Forwarded to Support desk. Ticket ${r.ticketCode}`);})}/>{canAssign&&<label className="text-sm font-semibold">Assigned employee{assignSelect(lead)}</label>}<p className="text-xs"><span className="rounded-full bg-muted px-2 py-0.5 font-semibold">{payStateLabel[d.leadPay[lead.id]??'none']}</span> <span className="text-muted-foreground">Won only after the payment is verified; a rejected payment moves the lead to Lost.</span></p><label className="text-sm font-semibold">Stage<select className={input} value={lead.stage} onChange={e=>moveLead(lead.id,e.target.value as typeof stages[number])}>{stages.map(s=><option key={s} value={s} disabled={s!==lead.stage&&!canMoveToStage(s,d.leadPay[lead.id]??'none',lead.referral_code??'').ok}>{stageLabels[s]}{s==='won'&&!canMoveToStage(s,d.leadPay[lead.id]??'none',lead.referral_code??'').ok?' (after payment is verified)':''}</option>)}</select></label><form className="mt-3 space-y-3" onSubmit={e=>{e.preventDefault();run(async()=>{await action({data:{kind:'activity',data:{leadId:lead.id,kind:noteKind,body:note}}});setNote('');});}}><select aria-label="Activity type" className={input} value={noteKind} onChange={e=>setNoteKind(e.target.value as typeof noteKind)}><option value="note">Note</option><option value="call">Call</option><option value="email">Email log</option><option value="meeting">Meeting</option></select><textarea aria-label="Activity note" value={note} required maxLength={3000} onChange={e=>setNote(e.target.value)} className={`${input} h-24 py-2`} placeholder="Log the conversation or next step…"/><Button type="submit" disabled={mutation.isPending}><Phone className="size-4"/>Log activity</Button></form><div className="mt-4 divide-y divide-border">{d.activities.filter(a=>a.lead_id===lead.id).map(a=><div key={a.id} className="py-3"><p className="text-sm">{a.body}</p><p className="mt-1 text-xs text-muted-foreground">{a.kind} · {new Date(a.created_at).toLocaleString('en-IN')}</p></div>)}</div></>}</DialogContent></Dialog>
 </>;
}
function Empty({text}:{text:string}){return <p className="py-10 text-sm text-muted-foreground">{text}</p>;}
// Prepares the student's acknowledgement PDF before the click so phone downloads keep the tap.
function CrmAckPdf({leadId}:{leadId:string}){
 const fetchAck=useServerFn(crmAcknowledgement);const [state,setState]=useState<{url:string;name:string}|{error:string}|null>(null);
 useEffect(()=>{let url='';let cancelled=false;setState(null);
  fetchAck({data:{leadId}}).then(async d=>{const m=await import('@/lib/education-support/acknowledgement');const blob=await m.buildAcknowledgementPdf(d);if(cancelled)return;url=URL.createObjectURL(blob);setState({url,name:`${d.ackNumber}.pdf`});}).catch(e=>{if(!cancelled)setState({error:e instanceof Error?e.message:'PDF could not be prepared.'});});
  return()=>{cancelled=true;if(url)URL.revokeObjectURL(url);};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[leadId]);
 if(state&&'error' in state)return <p className="text-xs text-muted-foreground">Acknowledgement PDF: {state.error}</p>;
 return <Button asChild variant="outline" size="sm" className="w-fit"><a href={state?.url||undefined} download={state?.name} aria-disabled={!state}><Download className="size-4"/>{state?'Download acknowledgement PDF':'Preparing acknowledgement PDF…'}</a></Button>;
}
function DataTable({headers,rows,newRows}:{headers:string[];rows:React.ReactNode[][];newRows?:boolean[]}){const ref=useRef<HTMLDivElement>(null);return <div ref={ref} className="dash-card overflow-x-auto">{rows.length>0&&<div className="flex justify-end px-2 pt-2"><TableCsvButton target={ref} name={headers[0]}/></div>}<table className="w-full min-w-[700px] text-left text-sm"><thead className="border-b border-border bg-surface"><tr>{headers.map(h=><th key={h} className="px-3 py-3 text-[10px] font-bold uppercase text-muted-foreground">{h}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i} className={`border-b border-border ${newRows?.[i]?'dash-new-row':''}`}>{r.map((c,j)=><td key={j} className="px-3 py-3.5 align-top">{c}</td>)}</tr>)}</tbody></table>{!rows.length&&<div className="px-4"><Empty text="No records yet"/></div>}</div>;}
function Priority(){return <label className="text-sm font-semibold">Priority<select name="priority" className={input}><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select></label>;}
// Fields of the "Set target" form: picks the person and shows this month's current target so a senior knows the floor.
function TargetFields({d,name,owners,initialOwner,month}:{d:Data;name:(id:string|null)=>string;owners:string[];initialOwner:string;month:string}){
 const [ownerId,setOwnerId]=useState(initialOwner);
 const cur=d.targets.find(t=>t.owner_id===ownerId&&t.month.startsWith(month));
 const salaryTarget=companyTargetOf(d,ownerId);
 const [revenue,setRevenue]=useState(String(cur?Number(cur.revenue_target):salaryTarget||''));
 const pick=(id:string)=>{setOwnerId(id);const c=d.targets.find(t=>t.owner_id===id&&t.month.startsWith(month));setRevenue(String(c?Number(c.revenue_target):companyTargetOf(d,id)||''));};
 const low=belowSalaryTarget(Number(revenue||0),salaryTarget);
 return <><label className="block text-sm font-semibold">Employee<select name="ownerId" className={input} value={ownerId} onChange={e=>pick(e.target.value)}>{owners.map(id=><option key={id} value={id}>{name(id)} · {d.members.find(m=>m.user_id===id)?.role??''}</option>)}</select></label>
  <label className="block text-sm font-semibold">Revenue target (₹)<span className="mt-1 flex gap-2"><input name="revenue" type="number" min={0} required value={revenue} onChange={e=>setRevenue(e.target.value)} className={`${input} mt-0`}/><Button type="button" variant="outline" disabled={!salaryTarget} onClick={()=>setRevenue(String(salaryTarget))} title="Fill the salary-based round figure">Auto calculate</Button></span></label>
  <p className="rounded-md border border-border bg-surface p-2 text-xs text-muted-foreground sm:col-span-2">Salary-based target: <b className="text-foreground">{salaryTarget?money(salaryTarget):'no salary on record'}</b>{cur?` · current for ${month}: ${money(Number(cur.revenue_target))} · ${cur.wins_target} wins · ${cur.calls_target} calls`:''}</p>
  {low&&<p role="alert" className="rounded-md border border-[var(--dash-warning)] bg-[color-mix(in_oklab,var(--dash-warning)_15%,transparent)] p-2 text-xs font-semibold sm:col-span-2">Warning: this is below the salary-based target ({money(salaryTarget)}). You can still save it.</p>}</>;
}
// Won + Accounts-verified payment → one Support desk ticket (BDE or senior). The database re-checks every rule.
function SupportHandoff({d,leadId,stage,note,setNote,busy,onForward}:{d:Data;leadId:string;stage:string;note:string;setNote:(v:string)=>void;busy:boolean;onForward:()=>void}){
 if(stage!=='won')return null;
 const done=d.handoffs?.find(h=>h.lead_id===leadId);
 if(done)return <p className="rounded-md border border-[var(--dash-success)] p-2 text-sm">Forwarded to Support desk · ticket <b>{done.ticket_code}</b> on {new Date(done.created_at).toLocaleDateString('en-IN')}</p>;
 const paid=d.collections.filter(c=>c.lead_id===leadId&&c.status==='verified').reduce((n,c)=>n+Number(c.amount),0);
 const check=canForwardToSupport({actorRole:d.role,stage,verifiedPaid:paid,alreadyForwarded:false});
 if(d.handoffs===null)return <p className="text-xs text-muted-foreground">Forward to Support: run database/update-2026-11-18-sales-hierarchy.sql once to switch this on.</p>;
 return <div className="rounded-lg border border-border bg-surface p-3"><p className="text-sm font-semibold">Forward to Support desk</p><p className="mt-1 text-xs text-muted-foreground">{check.ok?`Payment confirmed (${money(paid)} verified). Support will take the next steps with the customer.`:check.reason}</p>
  {check.ok&&<><textarea aria-label="Note for Support" value={note} maxLength={1000} onChange={e=>setNote(e.target.value)} className={`${input} h-16 py-2`} placeholder="What was sold and what the customer expects next (optional)"/><Button size="sm" className="mt-2" disabled={busy} onClick={onForward}><Send className="size-4"/>Forward to Support</Button></>}</div>;
}
