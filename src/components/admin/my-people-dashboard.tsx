import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import type { Session } from "@supabase/supabase-js";
import { BarChart3, BriefcaseBusiness, Network, Sparkles, GraduationCap, IndianRupee, LogOut, Rocket, ShieldCheck, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getAdminAccess } from "@/lib/admin-bootstrap.functions";
import { AuthForm } from "@/components/auth-form";
import { Button } from "@/components/ui/button";
import { DashboardGate, DashboardShell } from "@/components/dashboard/shell";
import { MyPeopleAdmin, type PeopleKind } from "./my-people";
import { PeopleAnalytics, PeopleMapping } from "./people-insights";
import { InvestorMatchDesk } from "./investor-match";
import { MentorStaffDesk, adminMentorItems } from "@/components/mentor/mentoring";
import { InvestmentStaffDesk, adminInvestmentItems } from "@/components/investment/staff";
import { AdminJuryTaggingDesk } from "@/components/investment/jury-tagging";

const titles: Record<PeopleKind, string> = { investors: "My Investors", mentors: "My Mentors", startups: "My Startups & Business", jury: "My Jury" };
const paths: Record<PeopleKind, "/my-investors" | "/my-mentors" | "/my-startups" | "/my-jury"> = { investors: "/my-investors", mentors: "/my-mentors", startups: "/my-startups", jury: "/my-jury" };

function menu(kind: PeopleKind) {
  const list0 = { key: "list", label: titles[kind], icon: Users };
  const extra = [...(kind === "jury" ? [] : [{ key: "analytics", label: "Analytics & performance", icon: BarChart3 }]), { key: "mapping", label: "RM / BDE mapping", icon: Network }, ...(kind === "investors" || kind === "startups" ? [{ key: "ai-match", label: "AI investor match", icon: Sparkles }] : [])];
  const list = list0;
  if (kind === "investors") return [list, ...extra, ...adminInvestmentItems.map(([key, label]) => ({ key, label, icon: IndianRupee }))];
  if (kind === "mentors") return [list, ...extra, ...adminMentorItems.map(([key, label]) => ({ key, label, icon: GraduationCap }))];
  if (kind === "jury") return [list, ...extra, { key: "jury-tags", label: "Valuation & Jury Tagging", icon: ShieldCheck }];
  return [list, ...extra, { key: "desk", label: "Startups & Funding desk", icon: Rocket }];
}

function Panel({ kind, tab, uid }: { kind: PeopleKind; tab: string; uid: string }) {
  if (tab === "list") return <MyPeopleAdmin kind={kind} />;
  if (tab === "analytics") return <PeopleAnalytics kind={kind} />;
  if (tab === "mapping") return <PeopleMapping kind={kind} />;
  if (tab === "ai-match") return <InvestorMatchDesk />;
  if (kind === "investors") return <InvestmentStaffDesk uid={uid} section={tab} />;
  if (kind === "mentors") return <MentorStaffDesk uid={uid} section={tab} />;
  if (kind === "jury") return <AdminJuryTaggingDesk uid={uid} />;
  return <div className="space-y-3"><p className="text-sm text-muted-foreground">Startups, businesses, funding stages and jury rounds are fully managed in the Startups & Funding desk.</p><Button asChild><Link to="/ventures"><BriefcaseBusiness className="size-4" />Open Startups & Funding desk</Link></Button></div>;
}

function useSessionUid(fallback: string) {
  const [uid, setUid] = useState(fallback);
  useEffect(() => {
    if (fallback) { setUid(fallback); return; }
    let live = true;
    void supabase.auth.getSession().then(({ data }) => { if (live) setUid(data.session?.user.id ?? ''); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { if (live) setUid(s?.user.id ?? ''); });
    return () => { live = false; sub.subscription.unsubscribe(); };
  }, [fallback]);
  return uid;
}

export function PeopleWorkspace({ kind, uid, admin = false }: { kind: PeopleKind; uid: string; admin?: boolean }) {
  const [tab, setTab] = useState('list');
  const realUid = useSessionUid(uid);
  const choices = admin ? menu(kind) : menu(kind).filter(t => t.key === 'list' || t.key === 'analytics');
  if (!realUid) return <p className="text-sm text-muted-foreground">Signing you in…</p>;
  return <div className="min-w-0 space-y-4">
    <div className="flex flex-wrap gap-2" role="tablist" aria-label={titles[kind]}>{choices.map(t => <Button key={t.key} role="tab" aria-selected={tab === t.key} size="sm" variant={tab === t.key ? 'default' : 'outline'} onClick={() => setTab(t.key)}><t.icon className="size-4" />{t.label}</Button>)}</div>
    <Panel key={`${kind}-${tab}`} kind={kind} tab={tab} uid={realUid} />
  </div>;
}

export function MyPeopleDashboard({ kind }: { kind: PeopleKind }) {
  const qc = useQueryClient();
  const check = useServerFn(getAdminAccess);
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [admin, setAdmin] = useState<boolean | null>(null);
  const [tab, setTab] = useState("list");
  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); }).catch(() => setReady(true));
    return () => sub.subscription.unsubscribe();
  }, []);
  const uid = session?.user.id;
  useEffect(() => {
    if (!uid) return; let live = true; setAdmin(null);
    check().then(r => { if (live) setAdmin(r.admin); }).catch(() => { if (live) setAdmin(false); });
    return () => { live = false; };
  }, [uid, check]);
  const signOut = async () => { await qc.cancelQueries(); qc.clear(); await supabase.auth.signOut(); };
  const title = titles[kind];
  if (session && admin && uid) return <DashboardShell workspace={title} groups={[{ title, items: menu(kind) }]} active={tab} onSelect={setTab}
    user={{ name: session.user.email ?? "", detail: "Administrator" }} onSignOut={() => void signOut()} signOutLabel="Sign out">
    <section className="min-w-0 p-4 sm:p-6"><Panel key={tab} kind={kind} tab={tab} uid={uid} /></section>
  </DashboardShell>;
  return <DashboardGate workspace={title} title="Admin sign in" intro="This dashboard is for the RILOYD administrator.">
    {!ready ? null
      : !session ? <AuthForm redirectPath={paths[kind]} />
      : admin === null ? <p className="text-sm text-muted-foreground">Checking access…</p>
      : <div className="dash-card p-5"><p className="text-sm">Only the administrator can open this dashboard.</p><div className="mt-4 flex flex-wrap gap-2"><Button asChild><Link to="/login">Go to my dashboard</Link></Button><Button variant="outline" onClick={() => void signOut()}><LogOut size={14} />Sign out</Button></div></div>}
  </DashboardGate>;
}
