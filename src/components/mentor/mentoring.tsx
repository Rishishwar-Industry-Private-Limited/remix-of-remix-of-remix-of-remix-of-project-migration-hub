import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Empty, ErrorNote, Field, Loading, Panel, Pill, Table, areaCls, inputCls } from '@/components/work/common';
import { accessModules, mentorBalance, moduleLabels, splitFee, type AccessModule, type AccessStatus } from '@/lib/mentor/rules';
import { MentorInvestmentReadiness } from '@/components/investment/staff';
import { PitchAiReviewButton } from '@/components/investment/pitch-ai-review';

/* ---------- shared data ---------- */
type Profile = { user_id: string; full_name: string; headline: string | null; bio: string | null; photo_url: string | null; linkedin_url: string | null; expertise: string[]; experience_years: number | null; city: string | null; session_fee: number; monthly_fee: number; status: string; rm_user_id: string | null; commission_pct: number };
type Ship = { mentorship_id: string; mentor_id: string; client_name: string; sector: string | null; status: string; plan: string; message: string | null; requested_by: string; created_at: string };
type Access = { id: string; mentorship_id: string; module: string; status: AccessStatus; note: string | null; created_at: string; decided_at: string | null };
type Session = { id: string; mentorship_id: string; starts_at: string; topic: string; meeting_link: string | null; status: string; rating: number | null; feedback: string | null; action_plan?: string | null; feedback_submitted_at?: string | null };
type Task = { id: string; mentorship_id: string; title: string; due_date: string | null; done: boolean };
type Txn = { id: string; mentor_id: string; mentorship_id: string | null; kind: string; gross: number; platform_fee: number; net: number; status: string; reference: string | null; note: string | null; created_at: string };

const db = supabase as unknown as { from: (t: string) => any; rpc: (f: string, a?: object) => any };
async function rows<T>(p: PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> { const { data, error } = await p; if (error) throw error; return data ?? []; }
const money = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const when = (s: string) => new Date(s).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
const tone = (s: string) => (['active', 'approved', 'verified', 'paid', 'done', 'completed'].includes(s) ? 'success' : ['pending', 'requested', 'limited', 'scheduled'].includes(s) ? 'warning' : ['rejected', 'revoked', 'declined', 'cancelled'].includes(s) ? 'danger' : 'muted') as 'success' | 'warning' | 'danger' | 'muted';
const S = ({ s }: { s: string }) => <Pill tone={tone(s)}>{s}</Pill>;
function useQ<T>(key: unknown[], fn: () => Promise<T>) { return useQuery({ queryKey: ['mentor', ...key], queryFn: fn }); }
function useRefresh() { const qc = useQueryClient(); return () => qc.invalidateQueries({ queryKey: ['mentor'] }); }
async function run(p: PromiseLike<{ error: unknown }>, ok: string, done: () => void) { const { error } = await p; if (error) toast.error((error as { message?: string }).message ?? 'Could not save'); else { toast.success(ok); done(); } }
function Q<T>({ q, children }: { q: { data?: T | undefined; isLoading: boolean; error: unknown }; children: (d: T) => ReactNode }) { if (q.isLoading) return <Loading />; if (q.error) return <ErrorNote error={q.error} />; return <>{children(q.data as T)}</>; }
function Stat({ label, value }: { label: string; value: ReactNode }) { return <div className="dash-card p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-bold">{value}</p></div>; }

const useShips = () => useQ<Ship[]>(['ships'], () => rows(db.rpc('mentor_my_startups')));
const useAccess = () => useQ<Access[]>(['access'], () => rows(db.from('mentor_access').select('*').order('created_at', { ascending: false })));
const useSessions = () => useQ<Session[]>(['sessions'], () => rows(db.from('mentor_sessions').select('*').order('starts_at', { ascending: false })));
const useTasks = () => useQ<Task[]>(['tasks'], () => rows(db.from('mentor_tasks').select('*').order('created_at', { ascending: false })));
const useTxns = () => useQ<Txn[]>(['txns'], () => rows(db.from('mentor_transactions').select('*').order('created_at', { ascending: false })));
const useProfiles = (verifiedOnly = false) => useQ<Profile[]>(['profiles', verifiedOnly], () => { let q = db.from('mentor_profiles').select('*').order('created_at', { ascending: false }); if (verifiedOnly) q = q.eq('status', 'verified'); return rows(q); });

/* ---------- LinkedIn-style profile card ---------- */
export function MentorCard({ p, action }: { p: Profile; action?: ReactNode }) {
  return <div className="dash-card overflow-hidden">
    <div className="h-14 bg-primary/15" />
    <div className="-mt-8 p-4">
      <div className="flex items-end gap-3">{p.photo_url ? <img src={p.photo_url} alt={p.full_name} className="size-16 rounded-full border-4 border-card object-cover" /> : <span className="flex size-16 items-center justify-center rounded-full border-4 border-card bg-accent text-xl font-bold text-primary">{p.full_name.slice(0, 1)}</span>}{p.status === 'verified' && <Pill tone="success">Verified mentor</Pill>}</div>
      <h3 className="mt-2 text-base font-bold">{p.full_name}</h3>
      {p.headline && <p className="text-sm text-muted-foreground">{p.headline}</p>}
      <p className="mt-1 text-xs text-muted-foreground">{[p.city, p.experience_years ? `${p.experience_years}+ years` : null].filter(Boolean).join(' · ')}</p>
      {p.expertise.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{p.expertise.map(x => <span key={x} className="rounded-full border border-border px-2 py-0.5 text-[11px]">{x}</span>)}</div>}
      {p.bio && <p className="mt-2 line-clamp-4 text-sm">{p.bio}</p>}
      <p className="mt-2 text-sm font-semibold">{money(p.session_fee)} / session · {money(p.monthly_fee)} / month</p>
      {p.linkedin_url && <a href={p.linkedin_url} target="_blank" rel="noreferrer" className="text-xs text-primary underline">LinkedIn profile</a>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  </div>;
}

export function MentorProfileForm({ uid, existing, onDone }: { uid: string; existing?: Profile | undefined; onDone: () => void }) {
  const [f, setF] = useState({ full_name: existing?.full_name ?? '', headline: existing?.headline ?? '', bio: existing?.bio ?? '', photo_url: existing?.photo_url ?? '', linkedin_url: existing?.linkedin_url ?? '', expertise: (existing?.expertise ?? []).join(', '), experience_years: String(existing?.experience_years ?? ''), city: existing?.city ?? '', session_fee: String(existing?.session_fee ?? ''), monthly_fee: String(existing?.monthly_fee ?? '') });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = () => {
    if (!f.full_name.trim()) { toast.error('Name is required'); return; }
    const row = { full_name: f.full_name.trim(), headline: f.headline || null, bio: f.bio || null, photo_url: f.photo_url || null, linkedin_url: f.linkedin_url || null, expertise: f.expertise.split(',').map(s => s.trim()).filter(Boolean), experience_years: Number(f.experience_years) || null, city: f.city || null, session_fee: Number(f.session_fee) || 0, monthly_fee: Number(f.monthly_fee) || 0 };
    void run(existing ? db.from('mentor_profiles').update({ ...row, updated_at: new Date().toISOString() }).eq('user_id', uid) : db.from('mentor_profiles').insert({ ...row, user_id: uid }), existing ? 'Profile saved' : 'Application sent — RILOYD will verify your profile', onDone);
  };
  return <div className="grid gap-3 sm:grid-cols-2">
    <Field label="Full name"><input className={inputCls} value={f.full_name} onChange={set('full_name')} /></Field>
    <Field label="Headline" hint="e.g. Ex-VP Product, fintech founder"><input className={inputCls} value={f.headline} onChange={set('headline')} /></Field>
    <Field label="Photo link"><input className={inputCls} value={f.photo_url} onChange={set('photo_url')} /></Field>
    <Field label="LinkedIn link"><input className={inputCls} value={f.linkedin_url} onChange={set('linkedin_url')} /></Field>
    <Field label="Expertise" hint="Comma separated"><input className={inputCls} value={f.expertise} onChange={set('expertise')} /></Field>
    <Field label="Years of experience"><input className={inputCls} inputMode="numeric" value={f.experience_years} onChange={set('experience_years')} /></Field>
    <Field label="City"><input className={inputCls} value={f.city} onChange={set('city')} /></Field>
    <Field label="Fee per session (₹)"><input className={inputCls} inputMode="numeric" value={f.session_fee} onChange={set('session_fee')} /></Field>
    <Field label="Monthly mentorship fee (₹)"><input className={inputCls} inputMode="numeric" value={f.monthly_fee} onChange={set('monthly_fee')} /></Field>
    <div className="sm:col-span-2"><Field label="About you"><textarea className={areaCls} value={f.bio} onChange={set('bio')} /></Field></div>
    <div className="sm:col-span-2"><Button onClick={save}>{existing ? 'Save profile' : 'Apply as mentor'}</Button></div>
  </div>;
}

/* ---------- sessions & tasks (both sides) ---------- */
function SessionFeedback({ id, onDone }: { id: string; onDone: () => void }) {
  const [rating, setRating] = useState(5); const [feedback, setFeedback] = useState(''); const [actionPlan, setActionPlan] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true); const { error } = await db.from('mentor_sessions').update({ rating, feedback: feedback.trim() || null, action_plan: actionPlan.trim() || null }).eq('id', id).is('rating', null); setBusy(false);
    if (error) toast.error(error.message); else { toast.success('Session rating and feedback saved'); onDone(); }
  };
  return <div className="mt-3 grid gap-2 rounded-lg border border-border p-3"><div className="flex flex-wrap items-center gap-2"><label className="text-xs font-semibold" htmlFor={`rating-${id}`}>Session CSAT</label><select id={`rating-${id}`} className="h-9 rounded border border-input bg-background px-2 text-xs" value={rating} onChange={event => setRating(Number(event.target.value))}>{[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{n} / 5</option>)}</select></div><textarea aria-label="Session written feedback" className={areaCls} placeholder="What worked well? What should improve?" value={feedback} onChange={event => setFeedback(event.target.value)} maxLength={2000} /><textarea aria-label="Post-session action plan" className={areaCls} placeholder="Action plan / next steps (optional)" value={actionPlan} onChange={event => setActionPlan(event.target.value)} maxLength={2000} /><Button size="sm" className="w-fit" disabled={busy} onClick={() => void submit()}>{busy ? 'Saving…' : 'Submit feedback'}</Button></div>;
}

function SessionsPanel({ ships, canRate }: { ships: { id: string; name: string }[]; canRate?: boolean }) {
  const q = useSessions(); const refresh = useRefresh();
  const [f, setF] = useState({ m: '', at: '', topic: '', link: '' });
  const name = (id: string) => ships.find(s => s.id === id)?.name ?? '—';
  const add = () => { if (!f.m || !f.at || !f.topic) { toast.error('Pick mentorship, time and topic'); return; } void run(db.from('mentor_sessions').insert({ mentorship_id: f.m, starts_at: new Date(f.at).toISOString(), topic: f.topic, meeting_link: f.link || null }), 'Session scheduled', () => { setF({ m: '', at: '', topic: '', link: '' }); void refresh(); }); };
  const set = (id: string, patch: object) => void run(db.from('mentor_sessions').update(patch).eq('id', id), 'Saved', () => void refresh());
  return <div className="grid gap-4">
    {ships.length > 0 && <Panel title="Schedule a session"><div className="grid gap-3 sm:grid-cols-4">
      <select className={inputCls} value={f.m} onChange={e => setF({ ...f, m: e.target.value })}><option value="">Mentorship…</option>{ships.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      <input type="datetime-local" className={inputCls} value={f.at} onChange={e => setF({ ...f, at: e.target.value })} />
      <input className={inputCls} placeholder="Topic" value={f.topic} onChange={e => setF({ ...f, topic: e.target.value })} />
      <input className={inputCls} type="url" placeholder="Optional custom HTTPS meeting link" value={f.link} onChange={e => setF({ ...f, link: e.target.value })} />
    </div><p className="mt-2 text-xs text-muted-foreground">Leave the link blank to generate a unique meeting room automatically. Meetings use the external Jitsi service.</p><Button className="mt-3" onClick={add}>Schedule</Button></Panel>}
    <Panel title="Sessions & calendar"><Q q={q}>{d => d.length === 0 ? <Empty>No sessions yet.</Empty> : <Table head={['When', 'With', 'Topic', 'Status', 'Rating', '']} exportName="mentor-sessions">{d.map(s => <tr key={s.id}><td>{when(s.starts_at)}</td><td>{name(s.mentorship_id)}</td><td>{s.topic}{s.meeting_link && <> · <a className="text-primary underline" href={s.meeting_link} target="_blank" rel="noreferrer">Join</a></>}</td><td><S s={s.status} /></td><td>{s.rating ? <><strong>{s.rating}/5</strong>{s.feedback && <span className="mt-1 block max-w-xs whitespace-pre-wrap text-xs">{s.feedback}</span>}{s.action_plan && <span className="mt-1 block max-w-xs whitespace-pre-wrap text-xs text-muted-foreground">Next: {s.action_plan}</span>}</> : '—'}</td>
      <td className="whitespace-nowrap">{s.status === 'scheduled' && <><Button size="sm" variant="outline" onClick={() => set(s.id, { status: 'completed' })}>Done</Button> <Button size="sm" variant="ghost" onClick={() => set(s.id, { status: 'cancelled' })}>Cancel</Button></>}
        {canRate && s.status === 'completed' && !s.rating && <SessionFeedback id={s.id} onDone={() => void refresh()} />}</td></tr>)}</Table>}</Q></Panel>
  </div>;
}

function TasksPanel({ ships }: { ships: { id: string; name: string }[] }) {
  const q = useTasks(); const refresh = useRefresh(); const [f, setF] = useState({ m: '', title: '', due: '' });
  const name = (id: string) => ships.find(s => s.id === id)?.name ?? '—';
  const add = () => { if (!f.m || !f.title) { toast.error('Pick mentorship and write the task'); return; } void run(db.from('mentor_tasks').insert({ mentorship_id: f.m, title: f.title, due_date: f.due || null }), 'Task added', () => { setF({ m: '', title: '', due: '' }); void refresh(); }); };
  return <Panel title="Tasks, milestones & recommendations">
    {ships.length > 0 && <div className="mb-4 grid gap-3 sm:grid-cols-4"><select className={inputCls} value={f.m} onChange={e => setF({ ...f, m: e.target.value })}><option value="">Mentorship…</option>{ships.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select><input className={`${inputCls} sm:col-span-2`} placeholder="Task or milestone" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /><input type="date" className={inputCls} value={f.due} onChange={e => setF({ ...f, due: e.target.value })} /><Button onClick={add}>Add</Button></div>}
    <Q q={q}>{d => d.length === 0 ? <Empty>No tasks yet.</Empty> : <Table head={['Task', 'Mentorship', 'Due', 'Done']}>{d.map(t => <tr key={t.id}><td className={t.done ? 'line-through text-muted-foreground' : ''}>{t.title}</td><td>{name(t.mentorship_id)}</td><td>{t.due_date ?? '—'}</td><td><input type="checkbox" checked={t.done} onChange={e => void run(db.from('mentor_tasks').update({ done: e.target.checked }).eq('id', t.id), 'Saved', () => void refresh())} /></td></tr>)}</Table>}</Q>
  </Panel>;
}

function AccessHistory({ name }: { name: (id: string) => string }) {
  const q = useQ<{ id: string; mentorship_id: string; module: string; old_status: string | null; new_status: string; created_at: string }[]>(['access-log'], () => rows(db.from('mentor_access_log').select('*').order('created_at', { ascending: false }).limit(300)));
  return <Panel title="Access history (audit log)"><Q q={q}>{d => d.length === 0 ? <Empty>No access activity yet.</Empty> : <Table head={['When', 'Mentorship', 'Part', 'Change']} exportName="mentor-access-log">{d.map(r => <tr key={r.id}><td>{when(r.created_at)}</td><td>{name(r.mentorship_id)}</td><td>{moduleLabels[r.module as AccessModule] ?? r.module}</td><td>{r.old_status ?? 'new'} → <S s={r.new_status} /></td></tr>)}</Table>}</Q></Panel>;
}

/* ---------- Mentor dashboard ---------- */
export const mentorSections = [
  { title: 'Mentor', items: [['m-overview', 'Overview'], ['m-startups', 'My Startups'], ['m-mgmt', 'Mentorship Management'], ['m-requests', 'Mentorship Requests'], ['m-sessions', 'Sessions & Calendar']] },
  { title: 'Startup access', items: [['m-workspace', 'Startup Workspace'], ['m-readiness', 'Investment Readiness Support'], ['m-access-req', 'Startup Access Requests'], ['m-access-ok', 'Approved Startup Access'], ['m-tasks', 'Tasks & Milestones']] },
  { title: 'Money', items: [['m-revenue', 'Revenue & Earnings'], ['m-txns', 'Transactions & Deductions'], ['m-withdraw', 'Withdrawals & Settlements']] },
  { title: 'Help & growth', items: [['m-rm', 'My Relationship Manager'], ['m-docs', 'Documents & Resources'], ['m-feedback', 'Performance & Feedback'], ['m-profile', 'My mentor profile']] },
] as const;

export function MentorWorkspace({ uid, section }: { uid: string; section: string }) {
  const prof = useQ<Profile | null>(['me', uid], async () => (await rows<Profile>(db.from('mentor_profiles').select('*').eq('user_id', uid)))[0] ?? null);
  const ships = useShips(); const access = useAccess(); const sessions = useSessions(); const txns = useTxns(); const refresh = useRefresh();
  const mine = (ships.data ?? []).filter(s => s.mentor_id === uid);
  const active = mine.filter(s => s.status === 'active');
  const opts = active.map(s => ({ id: s.mentorship_id, name: s.client_name }));
  const name = (id: string) => mine.find(s => s.mentorship_id === id)?.client_name ?? '—';
  const p = prof.data;
  if (prof.isLoading) return <Loading />;
  if (p && p.status !== 'verified' && section !== 'm-profile') return <Panel title="Profile under review"><p className="text-sm">RILOYD is verifying your mentor profile. Startups can find you once it is approved. You can still edit your profile meanwhile.</p></Panel>;
  const bal = mentorBalance(txns.data ?? []);
  switch (section) {
    case 'm-profile': return <div className="grid gap-4 lg:grid-cols-[1fr_320px]"><Panel title="My mentor profile"><MentorProfileForm uid={uid} existing={p ?? undefined} onDone={() => void refresh()} /></Panel>{p && <MentorCard p={p} />}</div>;
    case 'm-startups': case 'm-mgmt': return <Panel title={section === 'm-startups' ? 'My Startups' : 'Mentorship Management'}><Q q={ships}>{() => mine.length === 0 ? <Empty>No startups yet. Startups find you from "Find a Mentor".</Empty> : <Table head={['Startup', 'Sector', 'Plan', 'Status', '']}>{mine.map(s => <tr key={s.mentorship_id}><td>{s.client_name}</td><td>{s.sector ?? '—'}</td><td>{s.plan}</td><td><S s={s.status} /></td><td>{s.status === 'active' && <Button size="sm" variant="outline" onClick={() => void run(db.from('mentorships').update({ status: 'completed', updated_at: new Date().toISOString() }).eq('id', s.mentorship_id), 'Marked completed', () => void refresh())}>Complete</Button>}</td></tr>)}</Table>}</Q></Panel>;
    case 'm-requests': { const req = mine.filter(s => s.status === 'requested'); return <Panel title="Mentorship Requests">{req.length === 0 ? <Empty>No new requests.</Empty> : <div className="grid gap-3">{req.map(s => <div key={s.mentorship_id} className="rounded-lg border border-border p-3"><p className="font-semibold">{s.client_name} <span className="text-xs text-muted-foreground">· {s.plan} · {when(s.created_at)}</span></p>{s.message && <p className="mt-1 text-sm">{s.message}</p>}<div className="mt-2 flex gap-2"><Button size="sm" onClick={() => void run(db.from('mentorships').update({ status: 'active' }).eq('id', s.mentorship_id), 'Accepted', () => void refresh())}>Accept</Button><Button size="sm" variant="outline" onClick={() => void run(db.from('mentorships').update({ status: 'declined' }).eq('id', s.mentorship_id), 'Declined', () => void refresh())}>Decline</Button></div></div>)}</div>}</Panel>; }
    case 'm-sessions': return <SessionsPanel ships={opts} />;
    case 'm-tasks': return <TasksPanel ships={opts} />;
    case 'm-workspace': return <StartupWorkspace ships={opts} />;
    case 'm-readiness': return <MentorInvestmentReadiness />;
    case 'm-access-req': return <MentorAccessRequests ships={opts} access={access.data ?? []} onDone={() => void refresh()} />;
    case 'm-access-ok': { const ok = (access.data ?? []).filter(a => a.status === 'approved' || a.status === 'limited'); return <div className="grid gap-4"><Panel title="Approved Startup Access">{ok.length === 0 ? <Empty>No access approved yet.</Empty> : <Table head={['Startup', 'Part', 'Level', 'Since']}>{ok.map(a => <tr key={a.id}><td>{name(a.mentorship_id)}</td><td>{moduleLabels[a.module as AccessModule] ?? a.module}</td><td><S s={a.status} /></td><td>{a.decided_at ? when(a.decided_at) : '—'}</td></tr>)}</Table>}</Panel><AccessHistory name={name} /></div>; }
    case 'm-revenue': return <div className="grid gap-4"><div className="grid gap-3 sm:grid-cols-3"><Stat label="Verified earnings (after platform fee)" value={money(bal.earned)} /><Stat label="Withdrawn / requested" value={money(bal.withdrawn)} /><Stat label="Available to withdraw" value={money(bal.available)} /></div><p className="text-xs text-muted-foreground">Platform commission on your fees: {p?.commission_pct ?? 20}%. Finance verifies each fee before it counts.</p></div>;
    case 'm-txns': return <TxnTable q={txns} />;
    case 'm-withdraw': return <Withdraw uid={uid} available={bal.available} txns={txns} />;
    case 'm-rm': return <MyRm />;
    case 'm-docs': return <Panel title="Documents & Resources"><ul className="list-disc space-y-1 pl-5 text-sm"><li>Startup documents open in "Startup Workspace" only after the startup approves the Documents / Pitch deck part.</li><li>Mentorship policy and code of conduct are shared by RILOYD Administrator.</li><li>For any problem use "Chat with Support" in the menu.</li></ul></Panel>;
    case 'm-feedback': { const rated = (sessions.data ?? []).filter(s => s.rating); const avg = rated.length ? (rated.reduce((a, s) => a + (s.rating ?? 0), 0) / rated.length).toFixed(1) : '—'; return <div className="grid gap-4"><div className="grid gap-3 sm:grid-cols-3"><Stat label="Average CSAT rating" value={avg} /><Stat label="Completed sessions" value={(sessions.data ?? []).filter(s => s.status === 'completed').length} /><Stat label="Written reviews" value={rated.filter(s => s.feedback).length} /></div><Panel title="Startup feedback & action plans">{rated.length ? <div className="grid gap-3">{rated.map(s => <article key={s.id} className="rounded-lg border border-border p-4"><p className="text-sm font-semibold">{s.topic} · {s.rating}/5</p>{s.feedback && <p className="mt-2 whitespace-pre-wrap text-sm">{s.feedback}</p>}{s.action_plan && <p className="mt-2 text-xs text-muted-foreground"><strong>Next steps:</strong> {s.action_plan}</p>}</article>)}</div> : <Empty>No session ratings yet. Startups can rate once after a session is completed.</Empty>}</Panel></div>; }
    default: return <div className="grid gap-4"><div className="grid gap-3 sm:grid-cols-4"><Stat label="Active startups" value={active.length} /><Stat label="New requests" value={mine.filter(s => s.status === 'requested').length} /><Stat label="Upcoming sessions" value={(sessions.data ?? []).filter(s => s.status === 'scheduled').length} /><Stat label="Available balance" value={money(bal.available)} /></div>{p && <div className="max-w-sm"><MentorCard p={p} /></div>}</div>;
  }
}

function StartupWorkspace({ ships }: { ships: { id: string; name: string }[] }) {
  const [m, setM] = useState(ships[0]?.id ?? '');
  const q = useQ<Record<string, unknown> | null>(['ws', m], async () => { if (!m) return null; const { data, error } = await db.rpc('mentor_startup_data', { _mentorship: m }); if (error) throw error; return data as Record<string, unknown>; });
  if (ships.length === 0) return <Panel title="Startup Workspace"><Empty>No active startups yet.</Empty></Panel>;
  return <Panel title="Startup Workspace" actions={<select className={inputCls} value={m} onChange={e => setM(e.target.value)}>{ships.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}>
    <Q q={q}>{d => { if (!d) return <Empty>Pick a startup.</Empty>; const mods = (d['modules'] as string[]) ?? []; if (!mods.length) return <Empty>The startup has not approved any part yet. Ask from "Startup Access Requests".</Empty>;
      return <div className="grid gap-3 sm:grid-cols-2">{mods.map(k => { const v = d[k] as Record<string, unknown> | undefined; return <div key={k} className="rounded-lg border border-border p-3"><p className="text-sm font-semibold">{moduleLabels[k as AccessModule] ?? k}</p>
        {k === 'pitch_deck' ? <PitchView deck={(v ?? {}) as Deck} /> : k === 'documents' ? <p className="text-xs text-muted-foreground">Documents are shared by the startup on request.</p> : <dl className="mt-1 text-sm">{Object.entries(v ?? {}).map(([a, b]) => <div key={a} className="flex justify-between gap-2"><dt className="text-muted-foreground">{a}</dt><dd>{String(b ?? '—')}</dd></div>)}</dl>}</div>; })}</div>; }}</Q>
  </Panel>;
}

function MentorAccessRequests({ ships, access, onDone }: { ships: { id: string; name: string }[]; access: Access[]; onDone: () => void }) {
  const [m, setM] = useState(''); const [mods, setMods] = useState<string[]>([]); const [note, setNote] = useState('');
  const name = (id: string) => ships.find(s => s.id === id)?.name ?? '—';
  const ask = async () => {
    if (!m || !mods.length) { toast.error('Pick a startup and at least one part'); return; }
    for (const mod of mods) { const ex = access.find(a => a.mentorship_id === m && a.module === mod);
      const r = ex ? await db.from('mentor_access').update({ status: 'pending', note: note || null }).eq('id', ex.id) : await db.from('mentor_access').insert({ mentorship_id: m, module: mod, note: note || null });
      if (r.error) { toast.error(r.error.message); return; } }
    toast.success('Request sent to the startup'); setMods([]); setNote(''); onDone();
  };
  return <div className="grid gap-4"><Panel title="Ask a startup for access">{ships.length === 0 ? <Empty>No active startups.</Empty> : <div className="grid gap-3">
    <select className={inputCls} value={m} onChange={e => setM(e.target.value)}><option value="">Startup…</option>{ships.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
    <div className="flex flex-wrap gap-3">{accessModules.map(k => { const ex = access.find(a => a.mentorship_id === m && a.module === k); const blocked = ex && !['rejected', 'revoked'].includes(ex.status); return <label key={k} className={`flex items-center gap-1.5 text-sm ${blocked ? 'opacity-50' : ''}`}><input type="checkbox" disabled={!!blocked} checked={mods.includes(k)} onChange={e => setMods(e.target.checked ? [...mods, k] : mods.filter(x => x !== k))} />{moduleLabels[k]}{ex && <S s={ex.status} />}</label>; })}</div>
    <input className={inputCls} placeholder="Why do you need it? (optional)" value={note} onChange={e => setNote(e.target.value)} /><div><Button onClick={() => void ask()}>Send request</Button></div></div>}</Panel>
    <Panel title="My access requests">{access.length === 0 ? <Empty>None yet.</Empty> : <Table head={['Startup', 'Part', 'Status', 'Asked']}>{access.map(a => <tr key={a.id}><td>{name(a.mentorship_id)}</td><td>{moduleLabels[a.module as AccessModule] ?? a.module}</td><td><S s={a.status} /></td><td>{when(a.created_at)}</td></tr>)}</Table>}</Panel></div>;
}

function TxnTable({ q, staff }: { q: { data?: Txn[] | undefined; isLoading: boolean; error: unknown }; staff?: { names: Record<string, string>; act: (t: Txn, status: string) => void } }) {
  return <Panel title="Transactions & deductions"><Q q={q}>{d => d.length === 0 ? <Empty>No transactions yet.</Empty> : <Table head={['Date', ...(staff ? ['Mentor'] : []), 'Type', 'Gross', 'Platform fee', 'Net', 'Status', 'Reference', ...(staff ? [''] : [])]} exportName="mentor-transactions">{d.map(t => <tr key={t.id}><td>{when(t.created_at)}</td>{staff && <td>{staff.names[t.mentor_id] ?? '—'}</td>}<td>{t.kind}</td><td>{money(t.gross)}</td><td>{money(t.platform_fee)}</td><td>{money(t.net)}</td><td><S s={t.status} /></td><td>{t.reference ?? '—'}</td>
    {staff && <td className="whitespace-nowrap">{t.status === 'pending' && <><Button size="sm" variant="outline" onClick={() => staff.act(t, t.kind === 'withdrawal' ? 'paid' : 'verified')}>{t.kind === 'withdrawal' ? 'Mark paid' : 'Verify'}</Button> <Button size="sm" variant="ghost" onClick={() => staff.act(t, 'rejected')}>Reject</Button></>}</td>}</tr>)}</Table>}</Q></Panel>;
}

function Withdraw({ uid, available, txns }: { uid: string; available: number; txns: { data?: Txn[] | undefined; isLoading: boolean; error: unknown } }) {
  const [amt, setAmt] = useState(''); const [note, setNote] = useState(''); const refresh = useRefresh();
  const ask = () => { const n = Number(amt); if (!(n > 0) || n > available) { toast.error(`Enter up to ${money(available)}`); return; } void run(db.from('mentor_transactions').insert({ mentor_id: uid, kind: 'withdrawal', gross: n, net: n, platform_fee: 0, note: note || null }), 'Withdrawal requested — Finance will settle it', () => { setAmt(''); setNote(''); void refresh(); }); };
  const w = { ...txns, data: (txns.data ?? []).filter(t => t.kind === 'withdrawal') };
  return <div className="grid gap-4"><Panel title="Request a withdrawal"><p className="mb-3 text-sm">Available: <strong>{money(available)}</strong></p><div className="grid gap-3 sm:grid-cols-3"><input className={inputCls} inputMode="numeric" placeholder="Amount ₹" value={amt} onChange={e => setAmt(e.target.value)} /><input className={inputCls} placeholder="Bank / UPI note" value={note} onChange={e => setNote(e.target.value)} /><Button onClick={ask}>Request</Button></div></Panel><TxnTable q={w} /></div>;
}

function MyRm() {
  const q = useQ<{ name: string } | null>(['rm'], async () => { const { data, error } = await db.rpc('mentor_rm_info'); if (error) throw error; return data as { name: string } | null; });
  return <Panel title="My Relationship Manager"><Q q={q}>{d => d?.name ? <p className="text-sm">Your RM is <strong>{d.name}</strong>. Reach them through "Chat with Support" or WhatsApp in the menu.</p> : <Empty>An RM will be assigned by RILOYD Administrator soon.</Empty>}</Q></Panel>;
}

/* ---------- Pitch deck ---------- */
type Deck = Partial<Record<'problem' | 'solution' | 'market' | 'product' | 'business' | 'traction' | 'competition' | 'team' | 'financials' | 'ask', string>>;
const deckSlides: [keyof Deck, string][] = [['problem', 'Problem'], ['solution', 'Solution'], ['market', 'Market size'], ['product', 'Product'], ['business', 'Business model'], ['traction', 'Traction'], ['competition', 'Competition'], ['team', 'Team'], ['financials', 'Financials'], ['ask', 'The ask (funding & use)']];
function PitchView({ deck }: { deck: Deck }) { const has = deckSlides.filter(([k]) => deck[k]); return has.length ? <div className="mt-1 grid gap-2">{has.map(([k, l]) => <div key={k}><p className="text-xs font-semibold text-muted-foreground">{l}</p><p className="whitespace-pre-wrap text-sm">{deck[k]}</p></div>)}</div> : <p className="text-xs text-muted-foreground">Pitch deck not filled yet.</p>; }

export function PitchDeckBuilder({ uid }: { uid: string }) {
  const q = useQ<{ name: string; pitch_deck: Deck } | null>(['deck', uid], async () => (await rows<{ name: string; pitch_deck: Deck }>(db.from('venture_clients').select('name,pitch_deck').eq('owner_user_id', uid)))[0] ?? null);
  const [deck, setDeck] = useState<Deck | null>(null); const [view, setView] = useState(false);
  const d = deck ?? q.data?.pitch_deck ?? {};
  const save = () => void run(db.rpc('startup_save_pitch_deck', { _deck: d }), 'Pitch deck saved', () => setDeck(null));
  if (q.isLoading) return <Loading />;
  if (view) return <div><div className="mb-3 flex gap-2 print:hidden"><Button variant="outline" onClick={() => setView(false)}>Back to edit</Button><Button onClick={() => window.print()}>Download as PDF</Button></div>
    <div className="grid gap-4"><div className="dash-card flex aspect-video flex-col items-center justify-center p-8 text-center"><h2 className="text-3xl font-bold">{q.data?.name}</h2><p className="mt-2 text-muted-foreground">Investor pitch deck</p></div>
      {deckSlides.filter(([k]) => d[k]).map(([k, l], i) => <div key={k} className="dash-card flex aspect-video flex-col p-8 break-inside-avoid"><p className="text-xs text-muted-foreground">{i + 1}</p><h3 className="text-2xl font-bold">{l}</h3><p className="mt-4 whitespace-pre-wrap text-lg">{d[k]}</p></div>)}</div></div>;
  return <Panel title="Pitch deck" actions={<><PitchAiReviewButton target={{ source: 'slides', startupName: q.data?.name ?? '', slides: d }} title={`${q.data?.name || 'Startup'} — AI pitch score & detection`} /><Button variant="outline" onClick={() => setView(true)}>Preview slides</Button><Button onClick={save}>Save</Button></>}>
    <p className="mb-3 text-sm text-muted-foreground">Fill each slide in short points. Mentors see it only if you approve "Pitch deck" access. Use AI Score &amp; Detect to review investor readiness and AI-writing signals.</p>
    <div className="grid gap-3 sm:grid-cols-2">{deckSlides.map(([k, l]) => <Field key={k} label={l}><textarea className={areaCls} value={d[k] ?? ''} onChange={e => setDeck({ ...d, [k]: e.target.value })} /></Field>)}</div>
  </Panel>;
}

/* ---------- Startup (Client portal) ---------- */
export const startupMentorItems = [['sm-overview', 'Mentorship Overview'], ['sm-find', 'Find a Mentor'], ['sm-mine', 'My Mentors'], ['sm-requests', 'Mentorship Requests'], ['sm-plans', 'Mentorship Plans'], ['sm-sessions', 'Sessions & Calendar'], ['sm-workspace', 'Mentor Workspace'], ['sm-access', 'Mentor Access Management'], ['sm-approvals', 'Access Approval Requests'], ['sm-active', 'Active Permissions'], ['sm-history', 'Access History'], ['sm-tasks', 'Mentor Tasks & Recommendations'], ['sm-payments', 'Mentorship Payments'], ['sm-feedback', 'Feedback & Reviews'], ['sm-pitch', 'Pitch deck']] as const;

export function StartupMentoring({ uid, section }: { uid: string; section: string }) {
  const client = useQ<{ id: string } | null>(['client', uid], async () => (await rows<{ id: string }>(db.from('venture_clients').select('id').eq('owner_user_id', uid)))[0] ?? null);
  const ships = useQ<{ id: string; mentor_id: string; status: string; plan: string; message: string | null; created_at: string }[]>(['sships'], () => rows(db.from('mentorships').select('*').order('created_at', { ascending: false })));
  const mentors = useProfiles(true); const access = useAccess(); const refresh = useRefresh();
  const mName = (mid: string) => mentors.data?.find(p => p.user_id === mid)?.full_name ?? 'Mentor';
  const list = ships.data ?? []; const opts = list.filter(s => s.status === 'active').map(s => ({ id: s.id, name: mName(s.mentor_id) }));
  const shipName = (id: string) => mName(list.find(s => s.id === id)?.mentor_id ?? '');
  const request = (p: Profile, plan: string) => { const msg = window.prompt(`Message for ${p.full_name} (what help do you need?)`) ?? ''; if (!client.data) return; void run(db.from('mentorships').insert({ mentor_id: p.user_id, client_id: client.data.id, requested_by: 'startup', plan, message: msg || null }), 'Request sent to mentor', () => void refresh()); };
  const decide = (a: Access, status: AccessStatus) => void run(db.from('mentor_access').update({ status }).eq('id', a.id), `Access ${status}`, () => void refresh());
  const acc = access.data ?? [];
  switch (section) {
    case 'sm-pitch': return <PitchDeckBuilder uid={uid} />;
    case 'sm-find': case 'sm-plans': return <Q q={mentors}>{d => d.length === 0 ? <Panel title="Find a Mentor"><Empty>No verified mentors yet.</Empty></Panel> : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{d.map(p => { const linked = list.find(s => s.mentor_id === p.user_id); return <MentorCard key={p.user_id} p={p} action={linked ? <S s={linked.status} /> : <div className="flex gap-2"><Button size="sm" onClick={() => request(p, 'session')}>Book a session</Button><Button size="sm" variant="outline" onClick={() => request(p, 'monthly')}>Monthly plan</Button></div>} />; })}</div>}</Q>;
    case 'sm-mine': case 'sm-requests': { const show = section === 'sm-mine' ? list.filter(s => s.status === 'active' || s.status === 'completed') : list; return <Panel title={section === 'sm-mine' ? 'My Mentors' : 'Mentorship Requests'}>{show.length === 0 ? <Empty>Nothing yet. Use "Find a Mentor".</Empty> : <Table head={['Mentor', 'Plan', 'Status', 'Since', '']}>{show.map(s => <tr key={s.id}><td>{mName(s.mentor_id)}</td><td>{s.plan}</td><td><S s={s.status} /></td><td>{when(s.created_at)}</td><td>{s.status === 'active' && <Button size="sm" variant="ghost" onClick={() => void run(db.from('mentorships').update({ status: 'cancelled' }).eq('id', s.id), 'Mentorship ended', () => void refresh())}>End</Button>}</td></tr>)}</Table>}</Panel>; }
    case 'sm-sessions': return <SessionsPanel ships={opts} canRate />;
    case 'sm-feedback': return <SessionsPanel ships={[]} canRate />;
    case 'sm-tasks': return <TasksPanel ships={opts} />;
    case 'sm-workspace': return <Panel title="Mentor Workspace"><p className="text-sm">Your mentors see only the parts you approve. Change it any time in "Mentor Access Management".</p><div className="mt-3 flex flex-wrap gap-2">{opts.map(o => <span key={o.id} className="rounded-full border border-border px-3 py-1 text-sm">{o.name}: {acc.filter(a => a.mentorship_id === o.id && (a.status === 'approved' || a.status === 'limited')).map(a => moduleLabels[a.module as AccessModule]).join(', ') || 'no access'}</span>)}</div></Panel>;
    case 'sm-access': case 'sm-approvals': case 'sm-active': {
      const pend = acc.filter(a => a.status === 'pending'); const act = acc.filter(a => a.status === 'approved' || a.status === 'limited');
      const pendP = <Panel title="Access approval requests">{pend.length === 0 ? <Empty>No pending requests.</Empty> : <Table head={['Mentor', 'Part', 'Reason', '']}>{pend.map(a => <tr key={a.id}><td>{shipName(a.mentorship_id)}</td><td>{moduleLabels[a.module as AccessModule] ?? a.module}</td><td>{a.note ?? '—'}</td><td className="whitespace-nowrap"><Button size="sm" onClick={() => decide(a, 'approved')}>Approve</Button> <Button size="sm" variant="outline" onClick={() => decide(a, 'limited')}>Limited</Button> <Button size="sm" variant="ghost" onClick={() => decide(a, 'rejected')}>Reject</Button></td></tr>)}</Table>}</Panel>;
      const actP = <Panel title="Active permissions">{act.length === 0 ? <Empty>No mentor has access.</Empty> : <Table head={['Mentor', 'Part', 'Level', '']}>{act.map(a => <tr key={a.id}><td>{shipName(a.mentorship_id)}</td><td>{moduleLabels[a.module as AccessModule] ?? a.module}</td><td><S s={a.status} /></td><td className="whitespace-nowrap"><Button size="sm" variant="outline" onClick={() => decide(a, a.status === 'approved' ? 'limited' : 'approved')}>{a.status === 'approved' ? 'Make limited' : 'Make full'}</Button> <Button size="sm" variant="ghost" onClick={() => decide(a, 'revoked')}>Revoke</Button></td></tr>)}</Table>}</Panel>;
      return <div className="grid gap-4">{section !== 'sm-active' && pendP}{section !== 'sm-approvals' && actP}</div>;
    }
    case 'sm-history': return <AccessHistory name={shipName} />;
    case 'sm-payments': return <Panel title="Mentorship Payments"><Table head={['Mentor', 'Plan', 'Fee']}>{list.filter(s => s.status === 'active').map(s => { const p = mentors.data?.find(x => x.user_id === s.mentor_id); return <tr key={s.id}><td>{mName(s.mentor_id)}</td><td>{s.plan}</td><td>{p ? money(s.plan === 'monthly' ? p.monthly_fee : p.session_fee) : '—'}</td></tr>; })}</Table><p className="mt-3 text-xs text-muted-foreground">Pay through the RILOYD payment link from Support; Finance records it against your mentorship.</p></Panel>;
    default: return <div className="grid gap-3 sm:grid-cols-4"><Stat label="Active mentors" value={opts.length} /><Stat label="Pending requests" value={list.filter(s => s.status === 'requested').length} /><Stat label="Access waiting for you" value={acc.filter(a => a.status === 'pending').length} /><Stat label="Parts shared" value={acc.filter(a => a.status === 'approved' || a.status === 'limited').length} /></div>;
  }
}

/* ---------- Staff desks: Admin, Finance, Support, Sales RM ---------- */
export const adminMentorItems = [['mm-verify', 'Mentor Verification & Approval'], ['mm-rm', 'Mentor-RM Assignment'], ['mm-monitor', 'Mentorship Monitoring'], ['mm-commission', 'Commission Configuration'], ['mm-audit', 'Access Audit & Monitoring'], ['mm-reports', 'Mentor Reports'], ['mm-policies', 'Mentorship Policies']] as const;
export const financeMentorItems = [['mf-overview', 'Mentor Financial Overview'], ['mf-txns', 'Mentor Transactions'], ['mf-fee', 'Platform Fee & Commission'], ['mf-payables', 'Mentor Payables'], ['mf-settle', 'Settlement Management'], ['mf-withdraw', 'Withdrawal Processing'], ['mf-refunds', 'Refunds & Disputes'], ['mf-reports', 'Financial Reports']] as const;
export const supportMentorItems = [['ms-tickets', 'Mentor Support Tickets'], ['ms-startup', 'Startup Mentorship Support'], ['ms-access', 'Mentor Access Issues'], ['ms-payment', 'Payment & Settlement Issues'], ['ms-session', 'Session & Scheduling Issues'], ['ms-disputes', 'Mentorship Disputes'], ['ms-rm', 'RM Escalations'], ['ms-mentor-complaints', 'Mentor Complaints'], ['ms-startup-complaints', 'Startup Complaints']] as const;
export const rmItems = [['rm-overview', 'RM Overview'], ['rm-mentors', 'My Assigned Mentors'], ['rm-onboarding', 'Mentor Onboarding Coordination'], ['rm-mapping', 'Mentor-Startup Mapping'], ['rm-monitor', 'Mentorship Monitoring'], ['rm-sessions', 'Session Monitoring'], ['rm-performance', 'Mentor Performance'], ['rm-comms', 'Mentor Communication'], ['rm-issues', 'Mentor Issues & Escalations'], ['rm-reports', 'RM Reports']] as const;

function ShipsTable({ ships, names, filter }: { ships: Ship[]; names: Record<string, string>; filter?: (s: Ship) => boolean }) {
  const d = filter ? ships.filter(filter) : ships;
  return d.length === 0 ? <Empty>Nothing here.</Empty> : <Table head={['Mentor', 'Startup', 'Plan', 'Status', 'Since']} exportName="mentorships">{d.map(s => <tr key={s.mentorship_id}><td>{names[s.mentor_id] ?? '—'}</td><td>{s.client_name}</td><td>{s.plan}</td><td><S s={s.status} /></td><td>{when(s.created_at)}</td></tr>)}</Table>;
}

export function MentorStaffDesk({ uid, section }: { uid: string; section: string }) {
  const rm = section.startsWith('rm-');
  const profiles = useQ<Profile[]>(['profiles-staff', rm], () => { let q = db.from('mentor_profiles').select('*').order('created_at', { ascending: false }); if (rm) q = q.eq('rm_user_id', uid); return rows(q); });
  const ships = useShips(); const access = useAccess(); const sessions = useSessions(); const txns = useTxns(); const refresh = useRefresh();
  const staffList = useQ<{ user_id: string; full_name: string | null; email: string }[]>(['dir'], async () => section === 'mm-rm' ? rows(db.rpc('admin_user_directory')) : []);
  const ps = profiles.data ?? []; const names = Object.fromEntries(ps.map(p => [p.user_id, p.full_name]));
  const allShips = (ships.data ?? []).filter(s => !rm || names[s.mentor_id]);
  const shipName = (id: string) => { const s = allShips.find(x => x.mentorship_id === id); return s ? `${names[s.mentor_id] ?? 'Mentor'} ↔ ${s.client_name}` : '—'; };
  const upd = (id: string, patch: object, ok: string) => void run(db.from('mentor_profiles').update(patch).eq('user_id', id), ok, () => void refresh());
  const tx = txns.data ?? []; const verifiedFees = tx.filter(t => t.kind === 'fee' && t.status === 'verified');
  const act = (t: Txn, status: string) => { const ref = status === 'paid' ? window.prompt('UTR / payment reference') : null; if (status === 'paid' && !ref) return; void run(db.from('mentor_transactions').update({ status, ...(ref ? { reference: ref } : {}) }).eq('id', t.id), 'Updated', () => void refresh()); };
  const sessTable = (filter?: (s: Session) => boolean) => <Panel title="Sessions"><Q q={sessions}>{d => { const r = d.filter(s => allShips.some(x => x.mentorship_id === s.mentorship_id)).filter(filter ?? (() => true)); return r.length === 0 ? <Empty>No sessions.</Empty> : <Table head={['When', 'Mentorship', 'Topic', 'Status', 'Rating']} exportName="mentor-sessions">{r.map(s => <tr key={s.id}><td>{when(s.starts_at)}</td><td>{shipName(s.mentorship_id)}</td><td>{s.topic}</td><td><S s={s.status} /></td><td>{s.rating ?? '—'}</td></tr>)}</Table>; }}</Q></Panel>;
  const perf = <Panel title="Mentor performance"><Table head={['Mentor', 'Active startups', 'Completed sessions', 'Avg rating', 'Status']} exportName="mentor-performance">{ps.map(p => { const mine = allShips.filter(s => s.mentor_id === p.user_id).map(s => s.mentorship_id); const ss = (sessions.data ?? []).filter(s => mine.includes(s.mentorship_id)); const rated = ss.filter(s => s.rating); return <tr key={p.user_id}><td>{p.full_name}</td><td>{allShips.filter(s => s.mentor_id === p.user_id && s.status === 'active').length}</td><td>{ss.filter(s => s.status === 'completed').length}</td><td>{rated.length ? (rated.reduce((a, s) => a + (s.rating ?? 0), 0) / rated.length).toFixed(1) : '—'}</td><td><S s={p.status} /></td></tr>; })}</Table></Panel>;
  const ticketsNote = <Panel title="Raising and solving tickets"><p className="text-sm">Mentors and startups raise problems through "Chat with Support" in their menu. Those chats and tickets arrive in Support → Live chat and Unified inbox, the same ticket system used for everyone. Use the lists here to look up the mentorship, sessions, access and payments behind a ticket.</p></Panel>;
  if (profiles.isLoading) return <Loading />;
  if (profiles.error) return <ErrorNote error={profiles.error} />;
  switch (section) {
    case 'mm-verify': return <Panel title="Mentor verification & approval">{ps.length === 0 ? <Empty>No mentor applications yet. Mentors apply at /mentor.</Empty> : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{ps.map(p => <MentorCard key={p.user_id} p={p} action={<div className="flex items-center gap-2"><S s={p.status} />{p.status !== 'verified' && <Button size="sm" onClick={() => upd(p.user_id, { status: 'verified' }, 'Mentor verified')}>Verify</Button>}{p.status !== 'rejected' && <Button size="sm" variant="ghost" onClick={() => upd(p.user_id, { status: p.status === 'verified' ? 'suspended' : 'rejected' }, 'Updated')}>{p.status === 'verified' ? 'Suspend' : 'Reject'}</Button>}</div>} />)}</div>}</Panel>;
    case 'mm-rm': return <Panel title="Mentor-RM assignment"><Table head={['Mentor', 'RM (sales person)']}>{ps.map(p => <tr key={p.user_id}><td>{p.full_name}</td><td><select className={inputCls} value={p.rm_user_id ?? ''} onChange={e => upd(p.user_id, { rm_user_id: e.target.value || null }, 'RM assigned')}><option value="">Not assigned</option>{(staffList.data ?? []).map(u => <option key={u.user_id} value={u.user_id}>{u.full_name || u.email}</option>)}</select></td></tr>)}</Table></Panel>;
    case 'mm-commission': case 'mf-fee': return <Panel title="Platform fee & commission"><Table head={['Mentor', 'Commission %', 'Session fee', 'Monthly fee']}>{ps.map(p => <tr key={p.user_id}><td>{p.full_name}</td><td>{section === 'mm-commission' ? <input className={`${inputCls} w-24`} type="number" defaultValue={p.commission_pct} onBlur={e => Number(e.target.value) !== p.commission_pct && upd(p.user_id, { commission_pct: Math.min(100, Math.max(0, Number(e.target.value) || 0)) }, 'Commission saved')} /> : `${p.commission_pct}%`}</td><td>{money(p.session_fee)}</td><td>{money(p.monthly_fee)}</td></tr>)}</Table><p className="mt-3 text-sm">Platform fee earned so far: <strong>{money(verifiedFees.reduce((a, t) => a + t.platform_fee, 0))}</strong></p></Panel>;
    case 'mm-audit': case 'ms-access': return <div className="grid gap-4"><Panel title="Current access"><Table head={['Mentorship', 'Part', 'Status', 'Changed']} exportName="mentor-access">{(access.data ?? []).filter(a => section === 'mm-audit' || ['rejected', 'revoked', 'pending'].includes(a.status)).map(a => <tr key={a.id}><td>{shipName(a.mentorship_id)}</td><td>{moduleLabels[a.module as AccessModule] ?? a.module}</td><td><S s={a.status} /></td><td>{when(a.decided_at ?? a.created_at)}</td></tr>)}</Table></Panel><AccessHistory name={shipName} /></div>;
    case 'mm-policies': return <Panel title="Mentorship policies"><ul className="list-disc space-y-1 pl-5 text-sm"><li>Only verified mentors appear in "Find a Mentor".</li><li>A mentor sees startup data only for parts the startup approved; the startup can revoke any time. Every change is logged.</li><li>RMs coordinate mentors but never get startup private data.</li><li>Platform commission is set per mentor (default 20%) and applied when Finance records a fee.</li></ul><p className="mt-3 text-xs text-muted-foreground">To publish formal policy documents for sign-off, use Administrator → Company policies.</p></Panel>;
    case 'mm-monitor': case 'rm-monitor': case 'rm-mapping': case 'ms-startup': case 'ms-disputes': return <Panel title="Mentorships"><Q q={ships}>{() => <ShipsTable ships={allShips} names={names} {...(section === 'ms-disputes' ? { filter: (s: Ship) => ['cancelled', 'declined'].includes(s.status) } : {})} />}</Q></Panel>;
    case 'rm-sessions': case 'ms-session': return sessTable(section === 'ms-session' ? s => s.status === 'cancelled' || (s.status === 'scheduled' && new Date(s.starts_at) < new Date()) : undefined);
    case 'rm-performance': case 'mm-reports': case 'rm-reports': return <div className="grid gap-4"><div className="grid gap-3 sm:grid-cols-4"><Stat label="Mentors" value={ps.length} /><Stat label="Verified" value={ps.filter(p => p.status === 'verified').length} /><Stat label="Active mentorships" value={allShips.filter(s => s.status === 'active').length} /><Stat label="Completed sessions" value={(sessions.data ?? []).filter(s => s.status === 'completed').length} /></div>{perf}</div>;
    case 'rm-mentors': case 'rm-onboarding': case 'rm-comms': { const d = section === 'rm-onboarding' ? ps.filter(p => p.status !== 'verified') : ps; return <Panel title={section === 'rm-onboarding' ? 'Mentors still in onboarding' : 'My assigned mentors'}>{d.length === 0 ? <Empty>No mentors assigned to you yet. Administrator assigns them in Mentor-RM Assignment.</Empty> : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{d.map(p => <MentorCard key={p.user_id} p={p} action={<S s={p.status} />} />)}</div>}{section === 'rm-comms' && <p className="mt-3 text-xs text-muted-foreground">Message mentors from WhatsApp or Email in the menu.</p>}</Panel>; }
    case 'rm-issues': case 'ms-tickets': case 'ms-rm': case 'ms-mentor-complaints': case 'ms-startup-complaints': return ticketsNote;
    case 'mf-txns': case 'mf-settle': return <div className="grid gap-4"><RecordFee ships={allShips} profiles={ps} onDone={() => void refresh()} /><TxnTable q={txns} staff={{ names, act }} /></div>;
    case 'mf-withdraw': case 'ms-payment': case 'mf-payables': return <TxnTable q={{ ...txns, data: tx.filter(t => t.kind === 'withdrawal' && (section !== 'mf-payables' || t.status === 'pending')) }} staff={{ names, act }} />;
    case 'mf-refunds': return <div className="grid gap-4"><RecordFee ships={allShips} profiles={ps} onDone={() => void refresh()} refund /><TxnTable q={{ ...txns, data: tx.filter(t => t.kind === 'refund' || t.status === 'rejected') }} staff={{ names, act }} /></div>;
    case 'mf-overview': case 'mf-reports': { const gross = verifiedFees.reduce((a, t) => a + t.gross, 0); const plat = verifiedFees.reduce((a, t) => a + t.platform_fee, 0); const paid = tx.filter(t => t.kind === 'withdrawal' && t.status === 'paid').reduce((a, t) => a + t.net, 0); const pend = tx.filter(t => t.kind === 'withdrawal' && t.status === 'pending').reduce((a, t) => a + t.net, 0);
      return <div className="grid gap-4"><div className="grid gap-3 sm:grid-cols-4"><Stat label="Mentor fees collected" value={money(gross)} /><Stat label="Platform commission" value={money(plat)} /><Stat label="Paid to mentors" value={money(paid)} /><Stat label="Withdrawals waiting" value={money(pend)} /></div>{section === 'mf-reports' && <TxnTable q={txns} />}</div>; }
    default: return <div className="grid gap-3 sm:grid-cols-4"><Stat label="Mentors" value={ps.length} /><Stat label="Active mentorships" value={allShips.filter(s => s.status === 'active').length} /><Stat label="Upcoming sessions" value={(sessions.data ?? []).filter(s => s.status === 'scheduled' && allShips.some(x => x.mentorship_id === s.mentorship_id)).length} /><Stat label="Pending onboarding" value={ps.filter(p => p.status !== 'verified').length} /></div>;
  }
}

function RecordFee({ ships, profiles, onDone, refund }: { ships: Ship[]; profiles: Profile[]; onDone: () => void; refund?: boolean }) {
  const [m, setM] = useState(''); const [amt, setAmt] = useState(''); const [ref, setRef] = useState('');
  const ship = ships.find(s => s.mentorship_id === m); const p = profiles.find(x => x.user_id === ship?.mentor_id);
  const split = splitFee(Number(amt) || 0, p?.commission_pct ?? 20);
  const save = () => { if (!ship || !(split.gross > 0)) { toast.error('Pick mentorship and amount'); return; } void run(db.from('mentor_transactions').insert(refund ? { mentor_id: ship.mentor_id, mentorship_id: m, kind: 'refund', gross: split.gross, platform_fee: 0, net: -split.gross, status: 'verified', reference: ref || null } : { mentor_id: ship.mentor_id, mentorship_id: m, kind: 'fee', gross: split.gross, platform_fee: split.platform, net: split.net, status: 'verified', reference: ref || null }), refund ? 'Refund recorded' : 'Fee recorded', () => { setAmt(''); setRef(''); onDone(); }); };
  return <Panel title={refund ? 'Record a refund' : 'Record a mentorship fee received'}><div className="grid gap-3 sm:grid-cols-4"><select className={inputCls} value={m} onChange={e => setM(e.target.value)}><option value="">Mentorship…</option>{ships.map(s => <option key={s.mentorship_id} value={s.mentorship_id}>{(profiles.find(x => x.user_id === s.mentor_id)?.full_name ?? 'Mentor')} ↔ {s.client_name}</option>)}</select><input className={inputCls} inputMode="numeric" placeholder="Amount ₹" value={amt} onChange={e => setAmt(e.target.value)} /><input className={inputCls} placeholder="Transaction ID / UTR" value={ref} onChange={e => setRef(e.target.value)} /><Button onClick={save}>Save</Button></div>{!refund && split.gross > 0 && <p className="mt-2 text-xs text-muted-foreground">Platform fee {money(split.platform)} ({p?.commission_pct ?? 20}%) · mentor gets {money(split.net)}</p>}</Panel>;
}
