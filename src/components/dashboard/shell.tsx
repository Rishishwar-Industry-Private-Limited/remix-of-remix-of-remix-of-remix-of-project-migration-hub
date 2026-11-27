import { CareCompanion } from './care-companion';
import { Button } from '@/components/ui/button';
import { DashboardDensityPicker } from './density-picker';
import { SupportChatButton, SupportChatHub, useCustomerChat } from '@/components/support-chat/customer-chat';
import { useWhatsAppCheck, WhatsAppVerify } from './whatsapp-gate';
import { HeaderClock } from './header-clock';
import { EyeBreak } from './eye-break';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useDashboardTime } from '@/hooks/use-dashboard-time';
import { adminDashboardKeys } from '@/lib/dashboards';
import { createContext, lazy, Suspense, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { letterRpc } from '@/lib/letter-gard/api';
const SharedLetterGard = lazy(() => import('@/components/letter-gard/workspace').then(m => ({ default: m.LetterGard })));
import { WhatsAppHub, WhatsAppQuickChat } from '@/components/whatsapp/whatsapp-hub';
import { EmailHub, EmailQuickCompose } from '@/components/email/email-hub';
import { Link, useRouterState } from '@tanstack/react-router';
import { Eye, Moon, Sun, Palette, Check, ClipboardList, Headset, Landmark, SearchCheck, Users, BriefcaseBusiness, ChevronRight, ChevronDown, HandHeart, HeartHandshake, LayoutGrid, Link2, LogOut, Menu, PanelLeftClose, PanelLeftOpen, ShieldCheck, X, Rocket, Building2, GraduationCap, BadgeDollarSign, type LucideIcon, UsersRound, Megaphone, MessageCircle, Mail, CircleHelp, MessagesSquare } from 'lucide-react';
import { useMyDashboards } from '@/hooks/use-my-dashboards';
import { NotificationBell } from '@/components/work/notification-bell';
import { dashboardForPath, dashboards, type DashboardKey } from '@/lib/dashboards';
import { DASH_BG_CUSTOM_KEY, DASH_BG_EVENT, DASH_BG_KEY, backgroundsFor, bgPresets, readBgChoice, resolveBackground, themeBackgroundFor, type BgChoice } from '@/lib/dash-bg';
import { DASH_STYLE_EVENT, DASH_STYLE_KEY, dashStyleInfo, dashStyles, nextQuickStyle, readDashStyle, usesTopMenu, type DashStyle } from '@/lib/dash-style';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { DASH_THEME_EVENT, DASH_THEME_KEY, dashThemeLabels, dashThemes, nextDashTheme, readDashTheme, type DashTheme } from '@/lib/dash-theme';
import { DASH_ACCENT_EVENT, DASH_ACCENT_KEY, accentPresets, accentVars, readAccent } from '@/lib/dash-accent';
import { logActivity } from '@/lib/activity-log';
import { dashboardKeyForPath, guideSeenKey } from '@/lib/help/search';
import { HelpMenu } from '@/components/help/help-menu';
import { DashboardHelpCentre } from '@/components/help/dashboard-help';
import { GuideTour } from './guide-tour';
import { ProfileNudge } from '@/components/work/my-profile';
import { NewTag, WhatsNewButton, useWhatsNew } from './whats-new';
import { NewRecordsProvider } from './new-records';
import { DashboardSearch } from './dashboard-search';
import { LanguageSwitch } from './language-switch';
import { PortalAssistant } from './portal-assistant';
import { AccountSecurity, TwoStepChallenge, useNeedsTwoStep } from './two-step';
import { FirstPasswordChange, useMustChangePassword } from './first-password';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuthMethods } from '@/hooks/use-auth-methods';
import { isMenuGroupOpen, menuClosedKey, readClosedGroups, toggleMenuGroup } from '@/lib/dash-menu';
import logo from '@/assets/local/riloyd-logo.png.optimized.nav.webp';
import logoInk from '@/assets/local/riloyd-logo-dark.png.optimized.nav.webp';

export type ShellItem = { key: string; label: string; icon: LucideIcon; badge?: number | string };
export type ShellGroup = { title?: string; items: ShellItem[] };
export const dashboardIcons: Record<DashboardKey, LucideIcon> = { candidate: BriefcaseBusiness, institute: GraduationCap, mentor: GraduationCap, investor: BadgeDollarSign, admin: ShieldCheck, crm: BriefcaseBusiness, staff: Link2, 'my-volunteers': HeartHandshake, hr: Users, support: Headset, finance: Landmark, research: SearchCheck, work: ClipboardList, volunteer: HandHeart, ventures: Rocket, manpower: UsersRound, marketing: Megaphone, portal: Building2, 'my-investors': BadgeDollarSign, 'my-mentors': GraduationCap, 'my-startups': Rocket, 'my-jury': ShieldCheck };

/** Lets overview cards open the matching menu section when clicked. */
const ShellNav = createContext<{ items: ShellItem[]; go: (key: string) => void } | null>(null);
function matchItem(items: ShellItem[], label: string) {
  const words = label.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2 && !['total','this','month','today','my','the','and','all'].includes(w));
  let best: ShellItem | undefined; let score = 0;
  for (const i of items) { const l = i.label.toLowerCase(); const n = words.filter(w => l.includes(w) || l.includes(w.replace(/s$/, ''))).length; if (n > score) { score = n; best = i; } }
  return best;
}

const WIDTH = 272; // phone drawer width in px
const EDGE = 44; // a swipe must start this close to the left edge to open the menu (wide enough to begin clear of the phone's own back gesture)

type ShellProps = {
  workspace: string; groups: ShellGroup[]; active: string; onSelect: (key: string) => void;
  user?: { name: string; detail?: string }; onSignOut?: () => void; signOutLabel?: string; actions?: ReactNode; title?: string | undefined; subtitle?: string | undefined; children: ReactNode;
};

/** Shared employee/admin workspace frame. Accounts with an authenticator app must enter its code before any dashboard opens. */
export function DashboardShell(props: ShellProps) {
  const twoStep = useNeedsTwoStep(true);
  const firstPassword = useMustChangePassword();
  if (twoStep.state === 'checking' || firstPassword.state === 'checking') return <DashboardGate workspace={props.workspace} title="Checking your sign-in"><p className="text-sm text-muted-foreground">One moment…</p></DashboardGate>;
  if (twoStep.state === 'needed') return <DashboardGate workspace={props.workspace} title="Enter your 2-step code"><TwoStepChallenge onDone={twoStep.done} /></DashboardGate>;
  if (firstPassword.state === 'needed') return <DashboardGate workspace={props.workspace} title="Set your own password"><FirstPasswordChange onDone={firstPassword.done} /></DashboardGate>;
  return <WhatsAppStep {...props} />;
}

/** Every employee confirms their WhatsApp number with a code before a dashboard opens (decided on the server; a failed check never locks anyone out). */
function WhatsAppStep(props: ShellProps) {
  const wa = useWhatsAppCheck(true);
  if (wa.isPending) return <DashboardGate workspace={props.workspace} title="Checking your sign-in"><p className="text-sm text-muted-foreground">One moment…</p></DashboardGate>;
  if (wa.data?.needed) return <DashboardGate workspace={props.workspace} title="Confirm your WhatsApp number"><WhatsAppVerify /></DashboardGate>;
  return <ShellFrame {...props} />;
}

/** Dark left menu (collapses on computers, swipes in/out on phones) + sticky top bar. */
function ShellFrame({ workspace, groups: baseGroups, active: baseActive, onSelect: baseSelect, user, onSignOut, signOutLabel = 'Sign out', actions, title, subtitle, children }: ShellProps) {
  const [hub, setHub] = useState<'whatsapp' | 'email' | 'help-centre' | 'support-chat' | 'letters' | null>(null);
  const [helpArticle, setHelpArticle] = useState<string | null>(null);
  const dashKey = useRouterState({ select: s => dashboardKeyForPath(s.location.pathname) });
  const me = useMyDashboards(); const mine = me.dashboards ?? [];
  const letterAccess = useQuery({ queryKey: ['letter-access', me.uid], queryFn: () => letterRpc<boolean>('letter_gard_allowed'), enabled: Boolean(me.uid), retry: false });
  // Two-way chat with Support from every dashboard (the Support desk answers in its own Live chat section).
  const chatHere = dashKey !== 'support';
  const supportChat = useCustomerChat(chatHere ? me.uid ?? null : null, hub === 'support-chat');
  const chatItem: ShellItem = { key: 'support-chat', label: 'Chat with Support', icon: MessagesSquare, ...(supportChat.unread ? { badge: 'New' } : {}) };
  const groups: ShellGroup[] = [...baseGroups, ...(letterAccess.data && !baseGroups.some(g => g.items.some(i => /letter-gard|lg-outgoing/.test(i.key))) ? [{ title: 'Correspondence', items: [{ key: 'letters', label: 'Letter Gard', icon: ClipboardList }] }] : []), { title: 'Connect', items: [...(chatHere && me.uid ? [chatItem] : []), { key: 'whatsapp', label: 'WhatsApp', icon: MessageCircle }, { key: 'email', label: 'Email', icon: Mail }] }, { title: 'Help', items: [{ key: 'help-centre', label: 'Help centre', icon: CircleHelp }] }];
  const active = hub ?? baseActive;
  const onSelect = (k: string) => { if (k === 'letters' || k === 'whatsapp' || k === 'email' || k === 'help-centre' || k === 'support-chat') { setHub(k); setHelpArticle(null); return; } setHub(null); baseSelect(k); };
  const openHelp = (article?: string) => { setHub('help-centre'); setHelpArticle(article ?? null); window.scrollTo({ top: 0 }); };
  const [securityOpen, setSecurityOpen] = useState(false);
  const authMethods = useAuthMethods();
  const [collapsed, setCollapsed] = useState(false);
  const [dashStyle] = useDashStyle();
  const [dashMode] = useDashTheme();
  useDashBg(dashStyle, dashMode);
  const top = usesTopMenu(dashStyle);
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const current = groups.flatMap(g => g.items).find(i => i.key === active);
  // Only the dashboards this account may open are offered (decided by the database); none are shown in sample previews.
  const here = useRouterState({ select: s => dashboardForPath(s.location.pathname) });
  const staffUid = dashKey && adminDashboardKeys.includes(dashKey) ? me.uid : null;
  const dashboardTime = useDashboardTime(staffUid, dashKey ?? workspace);
  const news = useWhatsNew(dashKey, me.uid);
  const switchable = mine.length > 1;
  const content = useRef<HTMLDivElement>(null);

  // First-login guide: opens once per person on each dashboard, and again on request from Help.
  const [tour, setTour] = useState(false);
  useEffect(() => {
    if (!me.uid || !dashKey || !me.dashboards || window.localStorage.getItem(guideSeenKey(dashKey, me.uid))) return;
    const t = window.setTimeout(() => setTour(true), 900); return () => window.clearTimeout(t);
  }, [me.uid, me.dashboards, dashKey]);
  const closeTour = () => { if (me.uid && dashKey) window.localStorage.setItem(guideSeenKey(dashKey, me.uid), '1'); setTour(false); };

  // Soft fade when moving between sections (no remount, so section state and alerts are kept).
  const firstPaint = useRef(true);
  useEffect(() => {
    if (firstPaint.current) { firstPaint.current = false; return; }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    content.current?.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.7,.2,1)' });
  }, [active]);

  // Activity log: every section (tab) opened, and leaving/returning to the browser tab (at most once a minute each way).
  const label = current?.label ?? active;
  useEffect(() => { if (me.uid) void logActivity('tab_change', { dashboard: workspace, section: label }); }, [me.uid, workspace, label]);
  useEffect(() => {
    if (!me.uid) return;
    const last: Record<string, number> = {};
    const onVis = () => { const ev = document.visibilityState === 'hidden' ? 'browser_tab_hidden' : 'browser_tab_visible'; if (Date.now() - (last[ev] ?? 0) < 60_000) return; last[ev] = Date.now(); void logActivity(ev, { dashboard: workspace, section: label }); };
    document.addEventListener('visibilitychange', onVis); return () => document.removeEventListener('visibilitychange', onVis);
  }, [me.uid, workspace, label]);
  const signOut = onSignOut ? async () => { await logActivity('logout', { dashboard: workspace, section: label }); onSignOut(); } : undefined;

  useEffect(() => { setCollapsed(window.localStorage.getItem('riloyd-dash-collapsed') === '1'); }, []);
  const toggleCollapsed = () => setCollapsed(c => { window.localStorage.setItem('riloyd-dash-collapsed', c ? '0' : '1'); return !c; });
  // Drop-down sections in the side menu (remembered per dashboard on this device).
  const [closedGroups, setClosedGroups] = useState<string[]>([]);
  useEffect(() => { setClosedGroups(readClosedGroups(window.localStorage.getItem(menuClosedKey(workspace)))); }, [workspace]);
  const toggleGroup = (title: string) => setClosedGroups(c => { const next = toggleMenuGroup(c, title); window.localStorage.setItem(menuClosedKey(workspace), JSON.stringify(next)); return next; });

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', key);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', key); };
  }, [open]);

  // Swipe right from the left edge opens the menu; swipe left closes it. The panel follows the finger.
  useEffect(() => {
    let start: { x: number; y: number; t: number } | null = null; let mode: 'open' | 'close' | null = null; let dx = 0; let locked: boolean | null = null;
    const paint = (offset: number) => {
      const p = panel.current; const s = shade.current; if (!p || !s) return;
      p.style.transition = 'none'; p.style.transform = `translateX(${offset}px)`;
      s.style.transition = 'none'; s.style.opacity = String(Math.max(0, Math.min(1, 1 + offset / WIDTH))); s.style.pointerEvents = 'none';
    };
    const clear = () => { for (const el of [panel.current, shade.current]) if (el) { el.style.transition = ''; el.style.transform = ''; el.style.opacity = ''; el.style.pointerEvents = ''; } };
    const down = (e: TouchEvent) => {
      if (window.innerWidth >= 1024 || e.touches.length !== 1) return;
      const t = e.touches[0]!; start = { x: t.clientX, y: t.clientY, t: Date.now() }; dx = 0; locked = null;
      mode = open ? 'close' : t.clientX <= EDGE ? 'open' : null;
    };
    const move = (e: TouchEvent) => {
      if (!start || !mode) return;
      const t = e.touches[0]!; dx = t.clientX - start.x; const dy = t.clientY - start.y;
      if (locked === null && Math.abs(dx) + Math.abs(dy) > 8) locked = Math.abs(dx) > Math.abs(dy);
      if (!locked) return;
      paint(mode === 'open' ? Math.min(0, -WIDTH + dx) : Math.min(0, dx));
    };
    const up = () => {
      if (!start || !mode) { start = null; return; }
      const fast = Math.abs(dx) / Math.max(1, Date.now() - start.t) > 0.5;
      const next = locked ? (mode === 'open' ? dx > WIDTH / 3 || (fast && dx > 0) : !(dx < -WIDTH / 3 || (fast && dx < 0))) : open;
      clear(); setOpen(next); start = null; mode = null;
    };
    window.addEventListener('touchstart', down, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('touchend', up); window.addEventListener('touchcancel', up);
    return () => { window.removeEventListener('touchstart', down); window.removeEventListener('touchmove', move); window.removeEventListener('touchend', up); window.removeEventListener('touchcancel', up); };
  }, [open]);

  const hide = collapsed ? 'lg:sr-only' : '';
  const initials = (user?.name ?? '?').replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean).slice(0, 2).map(s => s[0]!.toUpperCase()).join('') || '?';
  const navButton = (i: ShellItem) => <button key={i.key} type="button" data-tour-item={top ? undefined : i.key} title={collapsed ? i.label : undefined} aria-current={active === i.key ? 'page' : undefined}
    onClick={() => { onSelect(i.key); news.openItem(i.key); setOpen(false); window.scrollTo({ top: 0 }); }}
    className={`dash-nav-item ${active === i.key ? 'dash-nav-active' : ''} ${news.newKeys.has(i.key) ? 'dash-nav-new' : ''} ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}>
    <i.icon className="size-[18px] shrink-0" aria-hidden="true" /><span className={`min-w-0 flex-1 truncate text-left ${hide}`}>{i.label}</span>{news.newKeys.has(i.key) && <NewTag className={hide} />}
    {i.badge !== undefined && i.badge !== 0 && <span className={`dash-nav-badge ${collapsed ? 'lg:absolute lg:right-1.5 lg:top-1' : ''}`}>{i.badge}</span>}
  </button>;

  return <div data-dashboard-frame className="dash-shell admin-workspace min-h-screen bg-background text-foreground">
    <div ref={shade} aria-hidden="true" onClick={() => setOpen(false)} className={`fixed inset-0 z-40 bg-foreground/50 backdrop-blur-[2px] transition-opacity duration-300 lg:hidden ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`} />
    <aside ref={panel} data-tour={top ? undefined : 'menu'} aria-label={`${workspace} menu`} className={`dash-side fixed inset-y-0 left-0 z-50 flex w-[272px] flex-col transition-[transform,width] duration-300 ease-out lg:translate-x-0 ${open ? 'translate-x-0 shadow-2xl' : '-translate-x-full'} ${top ? 'lg:hidden' : collapsed ? 'lg:w-[76px]' : 'lg:w-64'}`}>
      <div className={`flex h-16 shrink-0 items-center gap-2 border-b border-[var(--dash-side-line)] px-4 ${collapsed ? 'lg:justify-center lg:px-2' : ''}`}>
        <img src={logo} alt="RILOYD" width={480} height={240} className={`dash-logo-white h-[43px] w-auto ${collapsed ? 'lg:h-[34px]' : ''}`} />
        <img src={logoInk} alt="" aria-hidden="true" width={480} height={240} className={`dash-logo-ink h-[43px] w-auto ${collapsed ? 'lg:h-[34px]' : ''}`} />
        <span className={`ml-auto rounded-md border border-[var(--dash-side-line)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--dash-side-muted)] ${hide}`}>{workspace}</span>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="ml-1 rounded-md p-1.5 text-[var(--dash-side-muted)] hover:text-[var(--dash-side-fg)] lg:hidden"><X className="size-5" /></button>
      </div>
      <nav className="dash-side-scroll flex-1 overflow-y-auto px-3 py-4">
        {groups.map((g, gi) => { const isOpen = isMenuGroupOpen(closedGroups, g.title, g.items.map(i => i.key), active); const holdsActive = g.items.some(i => i.key === active); const listId = `dash-menu-${gi}`;
          return <div key={g.title ?? gi} className="mb-3 last:mb-0">
          {g.title && <button type="button" onClick={() => toggleGroup(g.title!)} disabled={holdsActive} aria-expanded={isOpen} aria-controls={listId} title={holdsActive ? 'This section has the page you are on' : isOpen ? 'Close section' : 'Open section'}
            className={`group flex w-full items-center gap-1 rounded-md px-3 pb-1.5 pt-1 text-left text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--dash-side-muted)] hover:text-[var(--dash-side-fg)] disabled:cursor-default disabled:hover:text-[var(--dash-side-muted)] ${collapsed ? 'lg:hidden' : ''}`}>
            <span className="min-w-0 flex-1 truncate">{g.title}</span>
            {!isOpen && (() => { const n = g.items.reduce((t, i) => t + (typeof i.badge === 'number' ? i.badge : 0), 0); return n > 0 ? <span className="dash-nav-badge normal-case tracking-normal" aria-label={`${n} waiting inside`}>{n}</span> : null; })()}
            <ChevronDown aria-hidden="true" className={`size-3.5 shrink-0 transition-transform duration-200 ${isOpen ? '' : '-rotate-90'} ${holdsActive ? 'opacity-40' : ''}`} />
          </button>}
          {collapsed && gi > 0 && <div className="mx-3 mb-2 hidden h-px bg-[var(--dash-side-line)] lg:block" />}
          {/* When the menu is narrowed to icons every item stays visible, so nothing is hidden behind a closed section. */}
          <div id={listId} className={`space-y-0.5 ${isOpen ? '' : collapsed ? 'hidden lg:block' : 'hidden'}`}>{g.items.map(navButton)}</div>
        </div>; })}
        {switchable && <div className="mt-4 border-t border-[var(--dash-side-line)] pt-4">
          <button type="button" onClick={() => toggleGroup('My dashboards')} aria-expanded={!closedGroups.includes('My dashboards')} aria-controls="dash-menu-mine" className={`flex w-full items-center gap-1 rounded-md px-3 pb-1.5 pt-1 text-left text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--dash-side-muted)] hover:text-[var(--dash-side-fg)] ${collapsed ? 'lg:hidden' : ''}`}><span className="flex-1">My dashboards</span><ChevronDown aria-hidden="true" className={`size-3.5 transition-transform duration-200 ${closedGroups.includes('My dashboards') ? '-rotate-90' : ''}`} /></button>
          <div id="dash-menu-mine" className={`space-y-0.5 ${closedGroups.includes('My dashboards') ? (collapsed ? 'hidden lg:block' : 'hidden') : ''}`}>{mine.map(k => { const Icon = dashboardIcons[k]; const d = dashboards[k]; return <Link key={k} to={d.path} title={collapsed ? d.label : undefined} aria-current={k === here ? 'page' : undefined} onClick={() => setOpen(false)} className={`dash-nav-item ${k === here ? 'dash-nav-active' : ''} ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}><Icon className="size-[18px] shrink-0" aria-hidden="true" /><span className={`min-w-0 flex-1 truncate ${hide}`}>{d.label}</span></Link>; })}</div>
        </div>}
      </nav>
      <div className="shrink-0 border-t border-[var(--dash-side-line)] p-3">
        {user && <div className={`flex items-center gap-3 rounded-lg px-2 py-2 ${collapsed ? 'lg:justify-center lg:px-0' : ''}`} title={collapsed ? user.name : undefined}>
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{initials}</span>
          <span className={`min-w-0 ${hide}`}><span className="block truncate text-sm font-semibold text-[var(--dash-side-fg)]">{user.name}</span>{user.detail && <span className="block truncate text-xs text-[var(--dash-side-muted)]">{user.detail}</span>}</span>
        </div>}
        <ThemeSwitchButton collapsed={collapsed} hide={hide} />
        {signOut && <button type="button" onClick={() => setSecurityOpen(true)} title={collapsed ? 'Account security' : undefined} className={`dash-nav-item mt-1 ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}><ShieldCheck className="size-[18px] shrink-0" /><span className={hide}>Account security</span></button>}
        {signOut && <Dialog open={securityOpen} onOpenChange={setSecurityOpen}><DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>Account security</DialogTitle></DialogHeader><AccountSecurity allowTwoStep={authMethods.settings.auth_mfa} /></DialogContent></Dialog>}
        {signOut && <button type="button" onClick={() => void signOut()} title={collapsed ? signOutLabel : undefined} className={`dash-nav-item mt-1 ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}><LogOut className="size-[18px] shrink-0" /><span className={hide}>{signOutLabel}</span></button>}
      </div>
    </aside>

    <div className={`min-w-0 transition-[padding] duration-300 ease-out ${top ? '' : collapsed ? 'lg:pl-[76px]' : 'lg:pl-64'}`}>
      <header className="dash-topbar sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-border px-3 sm:gap-3 sm:px-6 lg:px-8">
        <button type="button" data-tour="menu-button" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open} className="-ml-1 rounded-md p-2 text-foreground hover:bg-muted lg:hidden"><Menu className="size-5" /></button>
        {top ? <span className="hidden lg:block"><img src={logo} alt="RILOYD" width={480} height={240} className="dash-logo-white h-[43px] w-auto" /><img src={logoInk} alt="" aria-hidden="true" width={480} height={240} className="dash-logo-ink h-[43px] w-auto" /></span>
          : <button type="button" onClick={toggleCollapsed} aria-label={collapsed ? 'Expand menu' : 'Collapse menu'} className="-ml-2 hidden rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground lg:inline-flex">{collapsed ? <PanelLeftOpen className="size-5" /> : <PanelLeftClose className="size-5" />}</button>}
        <div className="min-w-0 flex-1">
          <p className="hidden items-center gap-1 text-[11px] font-medium text-muted-foreground sm:flex">RILOYD<ChevronRight className="size-3" />{workspace}{current && <><ChevronRight className="size-3" />{current.label}</>}</p>
          <h1 className="hidden truncate text-base font-semibold leading-tight sm:block sm:text-lg">{title ?? current?.label ?? workspace}</h1>
        </div>
        <HeaderClock className="hidden shrink-0 xl:flex" staffTime={staffUid ? dashboardTime : undefined} />
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-2"><DashboardSearch groups={groups} onSelect={onSelect} mine={mine} here={here} /><HelpMenu dash={dashKey} onTour={() => setTour(true)} onHelp={openHelp} />{/* On phones WhatsApp and Email stay reachable from their menu sections, so the top bar fits. */}{chatHere && me.uid && supportChat.available && <SupportChatButton state={supportChat} onOpen={() => { onSelect('support-chat'); window.scrollTo({ top: 0 }); }} />}<span className="hidden sm:contents"><WhatsAppQuickChat /><EmailQuickCompose /></span>{/* Design style is a desktop/tablet choice; on narrow phones the top bar keeps only what fits. */}<span className="hidden min-[400px]:contents"><DashStylePicker /></span><DashThemeToggle /><DashboardDensityPicker /><LanguageSwitch />{actions}{me.uid && <WhatsNewButton news={news} onSelect={k => { const hit = groups.flatMap(g => g.items).find(i => i.key === k); if (hit) onSelect(hit.key); }} />}{me.uid && mine.length > 0 && <span data-tour="bell" className="contents"><NotificationBell uid={me.uid} onSection={k => { const all = groups.flatMap(g => g.items); const hit = all.find(i => i.key === k || i.key === `w-${k}`); if (hit) onSelect(hit.key); }} /></span>}{switchable && <Link to="/login" data-tour="switch" title="Switch dashboard" aria-label="Switch dashboard" className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border px-2.5 text-sm font-medium text-foreground hover:bg-muted"><LayoutGrid className="size-4" /><span className="hidden 2xl:inline">Dashboards</span></Link>}</div>
      </header>
      {top && <nav data-tour="menu" aria-label={`${workspace} menu`} className="dash-topnav sticky top-16 z-20 hidden border-b border-border lg:block">
        <div className="dash-side-scroll flex items-center gap-1 overflow-x-auto px-8 py-2">
          {groups.map((g, gi) => {
            const holdsActive = g.items.some(i => i.key === active);
            const badge = g.items.reduce((n, i) => n + (typeof i.badge === 'number' ? i.badge : 0), 0);
            const fresh = g.items.some(i => news.newKeys.has(i.key));
            const pick = (i: ShellItem) => { onSelect(i.key); news.openItem(i.key); window.scrollTo({ top: 0 }); };
            const inner = <>{g.title || 'Menu'}{fresh && <NewTag />}{badge > 0 && <span className="dash-nav-badge">{badge}</span>}{g.items.length > 1 && <ChevronDown className="size-4 shrink-0" aria-hidden="true" />}</>;
            const cls = `dash-top-item ${holdsActive ? 'dash-top-active' : ''}`;
            return <div key={g.title ?? gi} className="flex shrink-0 items-center gap-1">
              {gi > 0 && <span aria-hidden="true" className="mx-2 h-5 w-px bg-border" />}
              {g.items.length <= 1
                ? <button type="button" data-tour-item={g.items[0]?.key} aria-current={holdsActive ? 'page' : undefined} disabled={!g.items.length} onClick={() => { const i = g.items[0]; if (i) pick(i); }} className={cls}>{inner}</button>
                : <DropdownMenu><DropdownMenuTrigger asChild><button type="button" data-tour-item={g.items[0]?.key} className={cls}>{inner}</button></DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="dash-shell max-h-[70vh] min-w-56 overflow-y-auto">{g.items.map(i => <DropdownMenuItem key={i.key} aria-current={active === i.key ? 'page' : undefined} onSelect={() => pick(i)} className={`gap-2 ${active === i.key ? 'font-semibold text-primary' : ''}`}>
                    <i.icon className="size-4 shrink-0" aria-hidden="true" /><span className="flex-1">{i.label}</span>{news.newKeys.has(i.key) && <NewTag />}{i.badge !== undefined && i.badge !== 0 && <span className="dash-nav-badge">{i.badge}</span>}
                  </DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>}
            </div>;
          })}
          <span aria-hidden="true" className="mx-2 h-5 w-px shrink-0 bg-border" /><ThemeSwitchButton top />
        </div>
      </nav>}
      <main className="px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {/* Phones: the top bar is full of icons, so the page title gets its own line here. */}
        <h1 className="-mt-1 mb-2 text-lg font-semibold leading-tight sm:hidden">{title ?? current?.label ?? workspace}</h1>
        <HeaderClock className="mb-3 flex xl:hidden" staffTime={staffUid ? dashboardTime : undefined} />
        {subtitle && !hub && <p className="-mt-1 mb-5 text-sm text-muted-foreground">{subtitle}</p>}
        <ShellNav.Provider value={{ items: baseGroups.flatMap(g => g.items), go: k => { onSelect(k); window.scrollTo({ top: 0, behavior: 'smooth' }); } }}><div ref={content}>{hub === 'letters' ? <Suspense fallback={<p role="status">Loading letters…</p>}><SharedLetterGard /></Suspense> : hub === 'support-chat' ? <SupportChatHub state={supportChat} from={workspace} onClose={() => setHub(null)} /> : hub === 'whatsapp' ? <WhatsAppHub /> : hub === 'email' ? <EmailHub /> : hub === 'help-centre' ? <DashboardHelpCentre dash={dashKey ?? 'work'} mine={mine} article={helpArticle} onArticle={setHelpArticle} /> : <NewRecordsProvider uid={me.uid}>{me.uid && active !== 'w-profile' && baseGroups.some(g => g.items.some(i => i.key === 'w-profile')) && <ProfileNudge uid={me.uid} onOpen={() => { onSelect('w-profile'); window.scrollTo({ top: 0 }); }} />}{children}</NewRecordsProvider>}</div></ShellNav.Provider>
      </main>
    </div>
    {staffUid && <CareCompanion key={staffUid} uid={staffUid} />}
    {staffUid && <EyeBreak key={`eye-${staffUid}`} />}
    {tour && dashKey && <GuideTour dash={dashKey} groups={groups} onClose={closeTour} />}
    {me.uid && <PortalAssistant dash={dashKey} items={groups.flatMap(g => g.items).map(i => ({ key: i.key, label: i.label }))} onOpen={k => { onSelect(k); window.scrollTo({ top: 0 }); }} />}
  </div>;
}

/** Sign-in / access screens for the workspaces: same palette, centred card, no menu. */
export function DashboardGate({ workspace, title, intro, children }: { workspace: string; title: string; intro?: ReactNode; children: ReactNode }) {
  return <main className="dash-shell admin-workspace grid min-h-screen bg-background text-foreground lg:grid-cols-[1.05fr_1fr]">
    <section className="dash-side relative hidden flex-col justify-between overflow-hidden p-12 lg:flex">
      <img src={logo} alt="RILOYD" width={480} height={240} className="h-24 w-auto self-start" />
      <div className="relative z-10 max-w-md"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--dash-side-muted)]">{workspace}</p><h2 className="mt-3 text-4xl font-semibold leading-tight text-[var(--dash-side-fg)]">Our business.<br />Our performance.<br />One workspace.</h2></div>
      <p className="relative z-10 text-xs text-[var(--dash-side-muted)]">Secure sign-in · private workspace</p>
      <div aria-hidden="true" className="dash-gate-art absolute inset-0" />
    </section>
    <section className="flex min-w-0 flex-col lg:items-center lg:justify-center lg:px-10 lg:py-12">
      {/* Phones and tablets: dark branded band, then the sign-in sheet slides up over it. */}
      <div className="dash-side relative overflow-hidden px-5 pb-12 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-8 lg:hidden">
        <div aria-hidden="true" className="dash-gate-art absolute inset-0" />
        <div className="relative z-10 flex items-center justify-between gap-3"><img src={logo} alt="RILOYD" width={480} height={240} className="h-11 w-auto sm:h-14" /><DashThemeToggle /></div>
        <p className="relative z-10 mt-7 text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--dash-side-muted)]">{workspace}</p>
        <h1 className="relative z-10 mt-1.5 text-[26px] font-semibold leading-tight text-[var(--dash-side-fg)] sm:text-3xl">{title}</h1>
        {intro && <div className="relative z-10 mt-2 max-w-md text-sm leading-relaxed text-[var(--dash-side-muted)]">{intro}</div>}
      </div>
      <div className="relative z-10 -mt-6 flex-1 rounded-t-[28px] bg-background px-4 pb-[max(1.75rem,env(safe-area-inset-bottom))] pt-5 shadow-[0_-12px_30px_-18px_color-mix(in_oklab,var(--foreground)_35%,transparent)] sm:px-8 lg:mt-0 lg:w-full lg:max-w-md lg:flex-none lg:rounded-none lg:bg-transparent lg:p-0 lg:shadow-none">
        <div aria-hidden="true" className="mx-auto mb-4 h-1 w-10 rounded-full bg-border lg:hidden" />
        <div className="mx-auto w-full min-w-0 max-w-md">
          <div className="hidden lg:block">
            <div className="flex justify-end"><DashThemeToggle /></div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">{workspace}</p>
            <h1 className="mt-2 text-3xl font-semibold">{title}</h1>
            {intro && <div className="mt-2 text-sm text-muted-foreground">{intro}</div>}
          </div>
          <div className="lg:mt-6">{children}</div>
        </div>
      </div>
    </section>
  </main>;
}

/** KPI card used on dashboard overviews. */
export function KpiCard({ label, value, note, icon: Icon, tone = 'default', onClick }: { label: string; value: ReactNode; note?: ReactNode; icon?: LucideIcon; tone?: 'default' | 'success' | 'warning' | 'danger'; onClick?: () => void }) {
  const nav = useContext(ShellNav);
  const target = !onClick && nav ? matchItem(nav.items, label) : undefined;
  const click = onClick ?? (target ? () => nav!.go(target.key) : undefined);
  const color = tone === 'success' ? 'var(--dash-success)' : tone === 'warning' ? 'var(--dash-warning)' : tone === 'danger' ? 'var(--dash-danger)' : 'var(--primary)';
  const Tag = click ? 'button' : 'article';
  return <Tag {...(click ? { type: 'button' as const, onClick: click, title: target ? `Open ${target.label}` : undefined } : {})} className={`dash-card dash-kpi block w-full p-4 text-left sm:p-5 ${click ? 'dash-click' : ''}`}>
    <div className="flex items-start justify-between gap-3"><p className="text-xs font-medium text-muted-foreground">{label}</p>{Icon && <span className="flex size-8 shrink-0 items-center justify-center rounded-lg" style={{ color, background: `color-mix(in oklab, ${color} 10%, transparent)` }}><Icon className="size-4" /></span>}</div>
    <p className="dash-kpi-value mt-2 text-xl font-bold tabular-nums sm:text-2xl">{value}</p>
    {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
  </Tag>;
}

/** Current design style, kept in sync across every picker and shell on the page. */
export function useDashStyle(): [DashStyle, (s: DashStyle) => void] {
  const [style, setStyle] = useState<DashStyle>('classic');
  useEffect(() => {
    const sync = () => {
      const s = readDashStyle(window.localStorage.getItem(DASH_STYLE_KEY)); setStyle(s);
      const r = document.documentElement; if (s === 'classic') delete r.dataset['dashStyle']; else r.dataset['dashStyle'] = s;
    };
    sync(); window.addEventListener(DASH_STYLE_EVENT, sync); window.addEventListener('storage', sync);
    return () => { window.removeEventListener(DASH_STYLE_EVENT, sync); window.removeEventListener('storage', sync); };
  }, []);
  const choose = (s: DashStyle) => { window.localStorage.setItem(DASH_STYLE_KEY, s); window.dispatchEvent(new Event(DASH_STYLE_EVENT)); };
  return [style, choose];
}

/** Sidebar "Switch theme" button: each tap moves to the next design (Classic → Insight → Riloyd → Gen), saved on this device. */
function ThemeSwitchButton({ collapsed = false, hide = '', top = false }: { collapsed?: boolean; hide?: string; top?: boolean }) {
  const [style, choose] = useDashStyle();
  const next = nextQuickStyle(style);
  const label = `Switch theme to ${dashStyleInfo[next].label}`;
  if (top) return <button type="button" onClick={() => choose(next)} aria-label={label} title={label} className="dash-top-item"><Palette className="size-4 shrink-0" aria-hidden="true" />Theme: {dashStyleInfo[style].label}</button>;
  return <button type="button" onClick={() => choose(next)} aria-label={label} title={collapsed ? label : `Next: ${dashStyleInfo[next].label}`} className={`dash-nav-item ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}>
    <span className="dash-swatch dash-swatch-mini shrink-0" data-style={style} aria-hidden="true"><i /><i /></span>
    <span className={`min-w-0 flex-1 truncate text-left ${hide}`}>Switch theme</span>
    <span className={`rounded-md border border-[var(--dash-side-line)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--dash-side-muted)] ${hide}`}>{dashStyleInfo[style].label}</span>
  </button>;
}

/** Theme settings (top-bar palette button): design (Classic, Insight, Riloyd, Gen), mode (Light, Dark, Eye comfort) and a custom colour, all saved on this device. */

/** Background picture choice (per device); applies the picture to every dashboard. */
export function useDashBg(style: DashStyle, mode: DashTheme = 'light'): [BgChoice, (c: BgChoice, custom?: string) => boolean, string | null] {
  const [choice, setChoice] = useState<BgChoice>('theme'); const [custom, setCustom] = useState<string | null>(null);
  useEffect(() => {
    const sync = () => { setChoice(readBgChoice(window.localStorage.getItem(DASH_BG_KEY))); setCustom(window.localStorage.getItem(DASH_BG_CUSTOM_KEY)); };
    sync(); window.addEventListener(DASH_BG_EVENT, sync); window.addEventListener('storage', sync);
    return () => { window.removeEventListener(DASH_BG_EVENT, sync); window.removeEventListener('storage', sync); };
  }, []);
  const url = resolveBackground(choice, style, custom, mode);
  useEffect(() => {
    const r = document.documentElement;
    if (url) { r.dataset['dashBg'] = '1'; r.style.setProperty('--dash-bg-url', `url("${url}")`); } else { delete r.dataset['dashBg']; r.style.removeProperty('--dash-bg-url'); }
  }, [url]);
  const choose = (c: BgChoice, img?: string) => {
    try { if (img) window.localStorage.setItem(DASH_BG_CUSTOM_KEY, img); window.localStorage.setItem(DASH_BG_KEY, c); } catch { return false; }
    window.dispatchEvent(new Event(DASH_BG_EVENT)); return true;
  };
  return [choice, choose, url];
}
async function shrinkImage(file: File): Promise<string> {
  const src = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });
    const k = Math.min(1, 1920 / Math.max(img.width, img.height)); const c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.8);
  } finally { URL.revokeObjectURL(src); }
}
function BgPicker({ style, mode }: { style: DashStyle; mode: DashTheme }) {
  const [choice, choose] = useDashBg(style, mode); const [err, setErr] = useState('');
  const themeId = themeBackgroundFor(style, mode);
  const items = backgroundsFor(style, mode);
  const tile = (key: BgChoice, label: string, url: string | null) => <Button key={key} type="button" variant="outline" role="radio" aria-checked={choice === key} onClick={() => { setErr(''); choose(key); }} title={label} aria-label={label}
    className={`relative h-14 overflow-hidden rounded-lg border-2 bg-muted bg-cover bg-center text-[10px] font-semibold ${choice === key ? 'border-primary' : 'border-transparent'}`} style={url ? { backgroundImage: `url("${url}")` } : undefined}>
    <span className="absolute inset-x-0 bottom-0 bg-background/80 px-1 py-0.5 text-foreground">{label}</span></Button>;
  return <>
    <p className="px-2 pb-2 pt-3 text-xs font-semibold text-muted-foreground">Background picture · {mode === 'comfort' ? 'Eye Comfort' : mode === 'dark' ? 'Dark' : 'Light'} ({items.length})</p>
    <div role="radiogroup" aria-label="Background picture" className="grid grid-cols-3 gap-1.5 px-1">
      {tile('theme', 'Match design', themeId ? bgPresets.find(p => p.id === themeId)?.url ?? null : null)}
      {tile('none', 'None', null)}
      {items.map(p => tile(p.id, p.label, p.url))}
    </div>
    <label className="mt-2 flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-muted">
      <input type="file" accept="image/*" className="sr-only" onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; if (!f.type.startsWith('image/')) { setErr('Please choose a picture.'); return; }
        try { const data = await shrinkImage(f); setErr(choose('custom', data) ? '' : 'This picture is too big to save. Try a smaller one.'); } catch { setErr('Could not read this picture.'); } }} />
      <span className={`size-8 shrink-0 rounded border border-border ${choice === 'custom' ? 'ring-2 ring-primary' : ''}`} aria-hidden="true" />
      <span className="min-w-0 flex-1"><span className="block font-semibold">Upload my own picture</span><span className="block text-xs text-muted-foreground">{choice === 'custom' ? 'Using your picture' : 'Any photo from your device'}</span></span>
    </label>
    {err && <p className="px-2 text-xs text-destructive">{err}</p>}
  </>;
}

export function DashStylePicker() {
  const [style, choose] = useDashStyle();
  const [theme, setTheme] = useDashTheme();
  const [accent, setAccent] = useDashAccent();
  const [open, setOpen] = useState(false);
  const ModeIcon = { light: Sun, dark: Moon, comfort: Eye } as const;
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild><button type="button" data-tour="style" aria-label={`Theme settings: ${dashStyleInfo[style].label}. Change design, mode or colour`} title="Theme settings"
      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs font-semibold text-foreground hover:bg-muted">
      <Palette className="size-4" aria-hidden="true" /><span className="hidden 2xl:inline">{dashStyleInfo[style].label}</span>
    </button></PopoverTrigger>
    <PopoverContent align="end" className="max-h-[80vh] w-80 overflow-y-auto p-2">
      <p className="px-2 pb-2 pt-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Design</p>
      <div role="radiogroup" aria-label="Dashboard design" className="space-y-1">{dashStyles.map(s => <button key={s} type="button" role="radio" aria-checked={s === style} onClick={() => choose(s)}
        className={`flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-muted ${s === style ? 'bg-accent' : ''}`}>
        <span className="dash-swatch shrink-0" data-style={s} aria-hidden="true"><i /><i /></span>
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{dashStyleInfo[s].label}</span><span className="block text-xs text-muted-foreground">{dashStyleInfo[s].note}</span></span>
        {s === style && <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />}
      </button>)}</div>
      <p className="px-2 pb-2 pt-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Mode</p>
      <div role="radiogroup" aria-label="Mode" className="grid grid-cols-3 gap-1 px-1">{dashThemes.map(t => { const I = ModeIcon[t]; return <button key={t} type="button" role="radio" aria-checked={t === theme} onClick={() => setTheme(t)}
        className={`flex flex-col items-center gap-1 rounded-lg border p-2 text-xs font-semibold ${t === theme ? 'border-primary bg-accent text-accent-foreground' : 'border-border hover:bg-muted'}`}><I className="size-4" aria-hidden="true" />{dashThemeLabels[t]}</button>; })}</div>
      <p className="px-2 pb-2 pt-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Colour</p>
      <div role="radiogroup" aria-label="Theme colour" className="flex flex-wrap gap-2 px-2">
        <button type="button" role="radio" aria-checked={accent === null} onClick={() => setAccent(null)} title="Design's own colour" aria-label="Design's own colour"
          className={`flex size-8 items-center justify-center rounded-full border-2 text-[10px] font-bold ${accent === null ? 'border-foreground' : 'border-border'}`}>Auto</button>
        {accentPresets.map(c => <button key={c.hex} type="button" role="radio" aria-checked={accent === c.hex} onClick={() => setAccent(c.hex)} title={c.label} aria-label={c.label}
          className={`flex size-8 items-center justify-center rounded-full border-2 ${accent === c.hex ? 'border-foreground' : 'border-transparent'}`} style={{ background: c.hex }}>
          {accent === c.hex && <Check className="size-4" style={{ color: accentVars(c.hex)['--dash-accent-fg'] }} aria-hidden="true" />}
        </button>)}
      </div>
      <label className="mt-2 flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-muted">
        <input type="color" value={accent ?? '#1d4ed8'} onChange={e => setAccent(e.target.value)} className="h-8 w-10 cursor-pointer rounded border border-border bg-transparent p-0.5" aria-label="Pick any colour" />
        <span className="min-w-0 flex-1"><span className="block font-semibold">Pick any colour</span><span className="block text-xs text-muted-foreground">{accent ? accent.toUpperCase() : 'Using the design colour'}</span></span>
      </label>
      <BgPicker style={style} mode={theme} />
      <p className="px-2 pb-1 pt-2 text-[11px] text-muted-foreground">Saved on this device. Every design works with every mode and colour.</p>
    </PopoverContent>
  </Popover>;
}

/** Light / Dark / Eye comfort, saved on this device and kept in sync across every toggle and the Theme settings. */
export function useDashTheme(): [DashTheme, (t: DashTheme) => void] {
  const [theme, setTheme] = useState<DashTheme>('light');
  useEffect(() => {
    const sync = () => {
      const t = readDashTheme(window.localStorage.getItem(DASH_THEME_KEY)); setTheme(t);
      const r = document.documentElement; if (t === 'light') delete r.dataset['dashTheme']; else r.dataset['dashTheme'] = t;
    };
    sync(); window.addEventListener(DASH_THEME_EVENT, sync); window.addEventListener('storage', sync);
    return () => { window.removeEventListener(DASH_THEME_EVENT, sync); window.removeEventListener('storage', sync); };
  }, []);
  const choose = (t: DashTheme) => { window.localStorage.setItem(DASH_THEME_KEY, t); window.dispatchEvent(new Event(DASH_THEME_EVENT)); };
  return [theme, choose];
}

/** Custom colour (null = the design's own colour), saved as { hex, vars } so the first-paint script can apply it without recalculating. */
export function useDashAccent(): [string | null, (hex: string | null) => void] {
  const [accent, setAccent] = useState<string | null>(null);
  useEffect(() => {
    const sync = () => {
      let hex: string | null = null;
      try { hex = readAccent((JSON.parse(window.localStorage.getItem(DASH_ACCENT_KEY) ?? 'null') as { hex?: string } | null)?.hex); } catch { hex = null; }
      setAccent(hex);
      const r = document.documentElement;
      if (!hex) { delete r.dataset['dashAccent']; for (const k of ['--dash-accent', '--dash-accent-fg', '--dash-accent-dark', '--dash-accent-dark-fg']) r.style.removeProperty(k); return; }
      for (const [k, v] of Object.entries(accentVars(hex))) r.style.setProperty(k, v);
      r.dataset['dashAccent'] = '1';
    };
    sync(); window.addEventListener(DASH_ACCENT_EVENT, sync); window.addEventListener('storage', sync);
    return () => { window.removeEventListener(DASH_ACCENT_EVENT, sync); window.removeEventListener('storage', sync); };
  }, []);
  const choose = (hex: string | null) => {
    const h = readAccent(hex);
    if (h) window.localStorage.setItem(DASH_ACCENT_KEY, JSON.stringify({ hex: h, vars: accentVars(h) })); else window.localStorage.removeItem(DASH_ACCENT_KEY);
    window.dispatchEvent(new Event(DASH_ACCENT_EVENT));
  };
  return [accent, choose];
}

/** Light → Dark → Eye comfort, saved on this device and applied to every workspace. */
export function DashThemeToggle() {
  const [theme, choose] = useDashTheme();
  const next = nextDashTheme(theme);
  const Icon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Eye;
  return <button type="button" data-tour="theme" onClick={() => choose(next)}
    aria-label={`Theme: ${dashThemeLabels[theme]}. Switch to ${dashThemeLabels[next]}`} title={`Theme: ${dashThemeLabels[theme]} — switch to ${dashThemeLabels[next]}`}
    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs font-semibold text-foreground hover:bg-muted">
    <Icon className="size-4" aria-hidden="true" /><span className="hidden 2xl:inline">{dashThemeLabels[theme]}</span>
  </button>;
}
