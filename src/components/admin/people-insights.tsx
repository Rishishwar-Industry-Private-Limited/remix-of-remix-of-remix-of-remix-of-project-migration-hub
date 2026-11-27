import { useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { average, countBy, investorScore, isInactive, mentorScore, workload, type Mapping } from "@/lib/admin/people-insights";
import { evaluateInvestmentChecklist, investmentChecklistForStartup } from "@/lib/investment/startup-docs";
import type { PeopleKind } from "./my-people";

const db = supabase as unknown as SupabaseClient;
async function rows<T>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> { const { data, error } = await q; if (error) throw error; return (data ?? []) as T[]; }
const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const day = (d: string | null) => d ? new Date(d).toLocaleDateString("en-IN") : "—";

function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return <div className="dash-card p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-bold">{value}</p>{hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}</div>;
}
function Bars({ title, data }: { title: string; data: { label: string; count: number }[] }) {
  const max = Math.max(1, ...data.map(d => d.count));
  return <div className="dash-card p-4"><p className="mb-3 text-sm font-semibold">{title}</p>{data.length === 0 ? <p className="text-sm text-muted-foreground">No data yet.</p> : <div className="space-y-2">{data.slice(0, 8).map(d => <div key={d.label} className="text-xs"><div className="flex justify-between"><span className="capitalize">{d.label.replaceAll("_", " ")}</span><span className="font-semibold">{d.count}</span></div><div className="mt-1 h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{ width: `${(d.count / max) * 100}%` }} /></div></div>)}</div>}</div>;
}
function T({ head, children }: { head: string[]; children: ReactNode }) {
  return <div className="overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[640px] text-left text-sm"><thead className="bg-surface text-xs text-muted-foreground"><tr>{head.map(h => <th key={h} className="px-3 py-2">{h}</th>)}</tr></thead><tbody className="[&_td]:border-t [&_td]:border-border [&_td]:px-3 [&_td]:py-2">{children}</tbody></table></div>;
}
function Score({ v }: { v: number }) { return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${v >= 70 ? "bg-primary/15 text-primary" : v >= 40 ? "bg-muted" : "bg-destructive/10 text-destructive"}`}>{v}</span>; }
function State({ q, children }: { q: { isPending: boolean; isError: boolean }; children: ReactNode }) {
  if (q.isPending) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (q.isError) return <p role="alert" className="text-sm text-muted-foreground">This could not load. Please try again.</p>;
  return <>{children}</>;
}

type Investor = { user_id: string; full_name: string; investor_code: string; status: string; industries: string[]; investor_type: string; max_ticket: number; created_at: string };
type Bid = { investor_user_id: string; funding_id: string; amount: number; status: string; updated_at: string };
type Funding = { id: string; startup_name: string; industry: string | null; stage: string | null; funding_required: number; status: string; rm_user_id: string | null; updated_at: string };
type Mentor = { user_id: string; full_name: string; status: string; expertise: string[]; city: string | null };
type Ship = { id: string; mentor_id: string; status: string; created_at: string; updated_at: string };
type Session = { mentorship_id: string; status: string; rating: number | null; starts_at: string; duration_minutes?: number | null };
const SESSION_MIN = 60;
const sessionHours = (ss: Session[]) => ss.filter(s => s.status === "completed").reduce((a, s) => a + Number(s.duration_minutes || SESSION_MIN), 0) / 60;
const replyHours = (ships: Ship[]) => { const v = ships.filter(s => s.status !== "requested" && s.updated_at > s.created_at).map(s => (Date.parse(s.updated_at) - Date.parse(s.created_at)) / 3600000); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const fmtReply = (h: number | null) => h == null ? "—" : h < 24 ? `${h.toFixed(1)} h` : `${(h / 24).toFixed(1)} days`;
type Client = { id: string; name: string; status: string; sector: string; kind: string; monthly_revenue: number | null; updated_at: string };
const closedBid = (s: string) => ["closed", "accepted", "deal_closed", "won"].includes(s);

function InvestorAnalytics() {
  const q = useQuery({ queryKey: ["people-insights", "investors"], retry: false, queryFn: async () => ({
    inv: await rows<Investor>(db.from("inv_investors").select("user_id,full_name,investor_code,status,industries,investor_type,max_ticket,created_at")),
    bids: await rows<Bid>(db.from("inv_bids").select("investor_user_id,funding_id,amount,status,updated_at")),
  }) });
  const d = q.data;
  const perf = useMemo(() => (d?.inv ?? []).map(i => {
    const b = (d?.bids ?? []).filter(x => x.investor_user_id === i.user_id);
    const last = b.map(x => x.updated_at).sort().at(-1) ?? null;
    const closed = b.filter(x => closedBid(x.status));
    return { ...i, bids: b.length, offered: b.reduce((a, x) => a + Number(x.amount || 0), 0), closed: closed.length, closedAmt: closed.reduce((a, x) => a + Number(x.amount || 0), 0), last, score: investorScore(b.length, closed.length, !isInactive(last)) };
  }).sort((a, b) => b.score - a.score), [d]);
  return <State q={q}>{d && <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-4"><Stat label="Investors" value={d.inv.length} hint={`${d.inv.filter(i => i.status === "verified" || i.status === "approved").length} verified`} /><Stat label="Total bids" value={d.bids.length} /><Stat label="Amount offered" value={inr(perf.reduce((a, p) => a + p.offered, 0))} /><Stat label="Deals closed" value={perf.reduce((a, p) => a + p.closed, 0)} hint={inr(perf.reduce((a, p) => a + p.closedAmt, 0))} /></div>
    <div className="grid gap-3 md:grid-cols-3"><Bars title="Sector interest" data={countBy(d.inv, i => i.industries)} /><Bars title="Investor type" data={countBy(d.inv, i => i.investor_type)} /><Bars title="Verification status" data={countBy(d.inv, i => i.status)} /></div>
    <p className="text-sm font-semibold">Performance (score out of 100)</p>
    <T head={["Investor", "Bids", "Offered", "Closed", "Last activity", "Score"]}>{perf.map(p => <tr key={p.user_id}><td className="font-semibold">{p.full_name}<span className="block text-xs font-normal text-muted-foreground">{p.investor_code}</span></td><td>{p.bids}</td><td>{inr(p.offered)}</td><td>{p.closed}</td><td>{day(p.last)}{isInactive(p.last) ? <span className="ml-1 text-xs text-destructive">inactive</span> : null}</td><td><Score v={p.score} /></td></tr>)}</T>
  </div>}</State>;
}

function MentorAnalytics() {
  const q = useQuery({ queryKey: ["people-insights", "mentors"], retry: false, queryFn: async () => ({
    m: await rows<Mentor>(db.from("mentor_profiles").select("user_id,full_name,status,expertise,city")),
    ships: await rows<Ship>(db.from("mentorships").select("id,mentor_id,status,created_at,updated_at")),
    sessions: await rows<Session>(db.from("mentor_sessions").select("*")),
  }) });
  const d = q.data;
  const perf = useMemo(() => (d?.m ?? []).map(m => {
    const mine = (d?.ships ?? []).filter(s => s.mentor_id === m.user_id);
    const ids = new Set(mine.map(s => s.id));
    const ss = (d?.sessions ?? []).filter(s => ids.has(s.mentorship_id));
    const done = ss.filter(s => s.status === "completed").length;
    const rating = average(ss.map(s => s.rating));
    return { ...m, mentees: ids.size, sessions: ss.length, done, rating, hours: sessionHours(ss), reply: replyHours(mine), last: ss.map(s => s.starts_at).sort().at(-1) ?? null, score: mentorScore(done, ss.length, rating) };
  }).sort((a, b) => b.score - a.score), [d]);
  return <State q={q}>{d && <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-4"><Stat label="Mentors" value={d.m.length} hint={`${d.m.filter(m => m.status === "approved").length} approved`} /><Stat label="Mentorships" value={d.ships.length} /><Stat label="Sessions done" value={`${d.sessions.filter(s => s.status === "completed").length} / ${d.sessions.length}`} /><Stat label="Average rating" value={average(d.sessions.map(s => s.rating))?.toFixed(1) ?? "—"} /><Stat label="Hours given" value={sessionHours(d.sessions).toFixed(1)} hint="Completed sessions (60 min if length not set)" /><Stat label="Avg reply time" value={fmtReply(replyHours(d.ships))} hint="Request to accept/decline" /></div>
    <div className="grid gap-3 md:grid-cols-3"><Bars title="Expertise" data={countBy(d.m, m => m.expertise)} /><Bars title="City" data={countBy(d.m, m => m.city)} /><Bars title="Session status" data={countBy(d.sessions, s => s.status)} /></div>
    <p className="text-sm font-semibold">Performance (score out of 100)</p>
    <T head={["Mentor", "Mentees", "Sessions", "Completed", "Rating", "Hours", "Reply time", "Last session", "Score"]}>{perf.map(p => <tr key={p.user_id}><td className="font-semibold">{p.full_name}</td><td>{p.mentees}</td><td>{p.sessions}</td><td>{p.done}</td><td>{p.rating?.toFixed(1) ?? "—"}</td><td>{p.hours.toFixed(1)}</td><td>{fmtReply(p.reply)}</td><td>{day(p.last)}</td><td><Score v={p.score} /></td></tr>)}</T>
  </div>}</State>;
}

const FUNNEL = ["submitted", "rm_review", "information_required", "approval_pending", "approved", "published", "closed"];
function StartupAnalytics() {
  const q = useQuery({ queryKey: ["people-insights", "startups"], retry: false, queryFn: async () => ({
    c: await rows<Client>(db.from("venture_clients").select("id,name,status,sector,kind,monthly_revenue,updated_at")),
    f: await rows<Funding>(db.from("inv_funding").select("id,startup_name,industry,stage,funding_required,status,rm_user_id,updated_at")),
    bids: await rows<Bid>(db.from("inv_bids").select("investor_user_id,funding_id,amount,status,updated_at")),
    docs: await rows<{ id: string; funding_id: string; name: string; kind: string; status: string }>(db.from("inv_documents").select("id,funding_id,name,kind,status")),
  }) });
  const d = q.data;
  const perf = useMemo(() => (d?.f ?? []).map(f => {
    const ds = (d?.docs ?? []).filter(x => x.funding_id === f.id);
    const check = evaluateInvestmentChecklist(investmentChecklistForStartup({ stage: f.stage, industry: f.industry }), ds);
    const b = (d?.bids ?? []).filter(x => x.funding_id === f.id);
    const raised = b.filter(x => closedBid(x.status)).reduce((a, x) => a + Number(x.amount || 0), 0);
    return { ...f, docs: ds.length, reqTotal: check.requiredTotal, reqUp: check.requiredUploaded, reqOk: check.requiredVerified, bids: b.length, offered: b.reduce((a, x) => a + Number(x.amount || 0), 0), raised, pct: f.funding_required > 0 ? Math.round((raised / f.funding_required) * 100) : 0 };
  }).sort((a, b) => b.pct - a.pct), [d]);
  return <State q={q}>{d && <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-4"><Stat label="Startups & businesses" value={d.c.length} /><Stat label="Funding applications" value={d.f.length} /><Stat label="Funding asked" value={inr(d.f.reduce((a, f) => a + Number(f.funding_required || 0), 0))} /><Stat label="Funding raised" value={inr(perf.reduce((a, p) => a + p.raised, 0))} /></div>
    <div className="grid gap-3 md:grid-cols-3"><Bars title="Funding pipeline" data={countBy(d.f, f => f.status).sort((a, b) => FUNNEL.indexOf(a.label) - FUNNEL.indexOf(b.label))} /><Bars title="Sector" data={countBy(d.c, c => c.sector)} /><Bars title="Startup / business status" data={countBy(d.c, c => c.status)} /></div>
    <p className="text-sm font-semibold">Fundraising progress</p>
    <T head={["Startup", "Stage", "Status", "Checklist ready", "Asked", "Bids", "Raised", "Progress"]}>{perf.map(p => <tr key={p.id}><td className="font-semibold">{p.startup_name}<span className="block text-xs font-normal text-muted-foreground">{p.industry ?? ""}</span></td><td>{p.stage ?? "—"}</td><td className="capitalize">{p.status.replaceAll("_", " ")}</td><td>{`${p.reqUp}/${p.reqTotal} req`}<span className="block text-xs text-muted-foreground">{`${p.reqOk} verified · ${p.docs} total`}</span></td><td>{inr(p.funding_required)}</td><td>{p.bids}</td><td>{inr(p.raised)}</td><td><Score v={Math.min(100, p.pct)} /></td></tr>)}</T>
  </div>}</State>;
}

export function PeopleAnalytics({ kind }: { kind: PeopleKind }) {
  if (kind === "investors") return <InvestorAnalytics />;
  if (kind === "mentors") return <MentorAnalytics />;
  if (kind === "startups") return <StartupAnalytics />;
  return <p className="text-sm text-muted-foreground">Jury performance is shown in Valuation & Jury Tagging.</p>;
}

type Person = { id: string; name: string; detail: string };
const people: Record<PeopleKind, () => Promise<Person[]>> = {
  investors: async () => (await rows<Investor>(db.from("inv_investors").select("user_id,full_name,investor_code"))).map(r => ({ id: r.user_id, name: r.full_name, detail: r.investor_code })),
  mentors: async () => (await rows<Mentor>(db.from("mentor_profiles").select("user_id,full_name,city"))).map(r => ({ id: r.user_id, name: r.full_name, detail: r.city ?? "" })),
  startups: async () => (await rows<Client>(db.from("venture_clients").select("id,name,sector"))).map(r => ({ id: r.id, name: r.name, detail: r.sector })),
  jury: async () => (await rows<{ user_id: string; name: string }>(db.from("venture_jurors").select("user_id,name"))).map(r => ({ id: r.user_id, name: r.name, detail: "Jury" })),
};
type Staff = { user_id: string; full_name: string | null; email: string; access: string[] | null };

export function PeopleMapping({ kind }: { kind: PeopleKind }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["people-mapping", kind], retry: false, queryFn: async () => ({
    p: await people[kind](),
    maps: await rows<Mapping & { note: string | null }>(db.from("admin_people_mapping").select("person_id,rm_user_id,bde_user_id,note").eq("kind", kind)),
    staff: await rows<Staff>(db.rpc("admin_user_directory")),
  }) });
  const [search, setSearch] = useState("");
  const [onlyOpen, setOnlyOpen] = useState(false);
  const d = q.data;
  const staff = (d?.staff ?? []).filter(s => (s.access ?? []).length > 0);
  const name = (id: string | null) => { const s = d?.staff.find(x => x.user_id === id); return s ? s.full_name || s.email : "—"; };
  const mapOf = (id: string) => d?.maps.find(m => m.person_id === id);
  const save = async (id: string, field: "rm_user_id" | "bde_user_id", value: string) => {
    const cur = mapOf(id);
    const { error } = await db.from("admin_people_mapping").upsert({ kind, person_id: id, rm_user_id: cur?.rm_user_id ?? null, bde_user_id: cur?.bde_user_id ?? null, [field]: value || null });
    if (error) toast.error(error.message); else { toast.success(field === "rm_user_id" ? "RM saved" : "BDE saved"); void qc.invalidateQueries({ queryKey: ["people-mapping", kind] }); }
  };
  const list = (d?.p ?? []).filter(p => `${p.name} ${p.detail}`.toLowerCase().includes(search.toLowerCase())).filter(p => !onlyOpen || !mapOf(p.id)?.rm_user_id || !mapOf(p.id)?.bde_user_id);
  const load = [...workload(d?.maps ?? []).entries()].sort((a, b) => (b[1].rm + b[1].bde) - (a[1].rm + a[1].bde));
  const unmapped = (d?.p ?? []).filter(p => !mapOf(p.id)?.rm_user_id).length;
  const sel = "h-9 w-full min-w-[160px] rounded-md border border-input bg-background px-2 text-sm";
  return <State q={q}>{d && <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-3"><Stat label="Total" value={d.p.length} /><Stat label="RM assigned" value={d.p.length - unmapped} /><Stat label="Without RM" value={unmapped} /></div>
    <div className="flex flex-wrap items-center gap-3"><Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search…" className="max-w-xs" aria-label="Search" /><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyOpen} onChange={e => setOnlyOpen(e.target.checked)} />Show only not fully mapped</label></div>
    <T head={["Name", "Details", "RM", "BDE"]}>{list.map(p => { const m = mapOf(p.id); return <tr key={p.id}><td className="font-semibold">{p.name}</td><td className="text-muted-foreground">{p.detail || "—"}</td>
      <td><select aria-label={`RM for ${p.name}`} className={sel} value={m?.rm_user_id ?? ""} onChange={e => void save(p.id, "rm_user_id", e.target.value)}><option value="">Not assigned</option>{staff.map(s => <option key={s.user_id} value={s.user_id}>{s.full_name || s.email}</option>)}</select></td>
      <td><select aria-label={`BDE for ${p.name}`} className={sel} value={m?.bde_user_id ?? ""} onChange={e => void save(p.id, "bde_user_id", e.target.value)}><option value="">Not assigned</option>{staff.map(s => <option key={s.user_id} value={s.user_id}>{s.full_name || s.email}</option>)}</select></td></tr>; })}</T>
    <p className="text-sm font-semibold">Staff workload</p>
    {load.length === 0 ? <p className="text-sm text-muted-foreground">Nobody mapped yet.</p> : <T head={["Staff", "As RM", "As BDE", "Total"]}>{load.map(([id, w]) => <tr key={id}><td className="font-semibold">{name(id)}</td><td>{w.rm}</td><td>{w.bde}</td><td>{w.rm + w.bde}</td></tr>)}</T>}
  </div>}</State>;
}
