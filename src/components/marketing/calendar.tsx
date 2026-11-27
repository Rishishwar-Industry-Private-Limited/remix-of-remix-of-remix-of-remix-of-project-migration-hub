import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Lock, LockOpen, Plus, Trash2, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { areaCls, Empty, ErrorNote, Field, inputCls, Loading, Panel, Pill } from '@/components/work/common';
import { dateTime, shortDate, todayIST } from '@/lib/requests';
import { addDays, addMonths, canClaimSlots, canPlanCalendar, categoryLabel, daysInMonth, monthGrid, monthStart, platformLabel, platforms, slotCategories, slotStatus, slotStatusLabels, weekDays, weekdayMon, type MarketingAccess, type SlotStatus } from '@/lib/marketing/rules';
import { istDay, usePeople, usePosts, useSlots, type MonthPlan, type Post, type Slot } from './data';
import { Composer, PostDetail, StatusTag } from './posts';

const slotColor: Record<SlotStatus, string> = { empty: 'var(--muted-foreground)', draft: 'var(--dash-warning)', approved: 'var(--dash-success)', scheduled: 'var(--dash-info)', published: 'var(--primary)' };
const weekdayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const monthName = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

function Legend() {
  return <div className="flex flex-wrap gap-3 text-xs">{(Object.keys(slotStatusLabels) as SlotStatus[]).map(s => <span key={s} className="flex items-center gap-1.5"><span className="size-3 rounded-sm" style={{ background: slotColor[s] }} />{slotStatusLabels[s]}</span>)}</div>;
}

/** Monthly scope planner + 30-day grid, weekly execution view and daily view. */
export function ContentCalendar({ access, uid, isAdmin }: { access: MarketingAccess; uid: string; isAdmin: boolean }) {
  const [day, setDay] = useState(todayIST());
  const [view, setView] = useState<'month' | 'week' | 'day'>('month');
  const first = monthStart(day);
  const from = view === 'month' ? addDays(first, -7) : view === 'week' ? weekDays(day)[0]! : day;
  const to = view === 'month' ? addDays(first, daysInMonth(first) + 7) : view === 'week' ? weekDays(day)[6]! : day;
  const slots = useSlots(from, to); const posts = usePosts();
  const [openSlot, setOpenSlot] = useState<Slot | 'new' | null>(null); const [newDate, setNewDate] = useState(day);
  const [openPost, setOpenPost] = useState<Post | null>(null);
  const qc = useQueryClient();
  const postsBySlot = new Map<string, Post[]>();
  for (const p of posts.data ?? []) if (p.slot_id) postsBySlot.set(p.slot_id, [...(postsBySlot.get(p.slot_id) ?? []), p]);
  const loose = (posts.data ?? []).filter(p => !p.slot_id && p.scheduled_at && p.status !== 'rejected');
  const step = (n: number) => setDay(view === 'month' ? addMonths(day, n) : addDays(day, n * (view === 'week' ? 7 : 1)));
  const planner = canPlanCalendar(access);
  async function move(slotId: string, to: string) {
    const s = slots.data?.find(x => x.id === slotId); if (!s || s.slot_date === to) return;
    const { error } = await supabase.from('mkt_content_slots').update({ slot_date: to }).eq('id', slotId);
    if (error) { toast.error(error.message); return; }
    // Approved posts in this slot move with it, keeping their time of day.
    for (const p of postsBySlot.get(slotId) ?? []) if (p.scheduled_at && p.status === 'approved') {
      const shift = (new Date(`${to}T00:00:00Z`).getTime() - new Date(`${s.slot_date}T00:00:00Z`).getTime());
      await supabase.from('mkt_posts').update({ scheduled_at: new Date(new Date(p.scheduled_at).getTime() + shift).toISOString() }).eq('id', p.id);
    }
    toast.success(`Moved to ${shortDate(to)}.`); void qc.invalidateQueries({ queryKey: ['mkt'] });
  }
  const Chip = ({ s }: { s: Slot }) => { const st = slotStatus(postsBySlot.get(s.id) ?? []); return <button type="button" draggable={planner} onDragStart={e => e.dataTransfer.setData('text/slot', s.id)} onClick={() => setOpenSlot(s)}
    className="flex w-full items-center gap-1 truncate rounded px-1.5 py-0.5 text-left text-[11px] font-medium" style={{ background: `color-mix(in oklab, ${slotColor[st]} 18%, transparent)`, borderLeft: `3px solid ${slotColor[st]}` }} title={`${categoryLabel(s.category)} · ${slotStatusLabels[st]}`}>
    {s.slot_time && <span className="tabular-nums">{s.slot_time.slice(0, 5)}</span>}<span className="truncate">{s.title || categoryLabel(s.category)}</span></button>; };
  return <div className="grid gap-5">
    <MonthPlanPanel month={first} access={access} />
    <Panel title={<span className="flex items-center gap-2"><Button size="icon" variant="ghost" aria-label="Previous" onClick={() => step(-1)}><ChevronLeft className="size-4" /></Button>{view === 'month' ? monthName(first) : view === 'week' ? `Week of ${shortDate(weekDays(day)[0])}` : shortDate(day)}<Button size="icon" variant="ghost" aria-label="Next" onClick={() => step(1)}><ChevronRight className="size-4" /></Button></span>}
      actions={<div className="flex flex-wrap gap-1">{(['month', 'week', 'day'] as const).map(v => <Button key={v} size="sm" variant={view === v ? 'default' : 'outline'} onClick={() => setView(v)}>{v === 'month' ? 'Monthly' : v === 'week' ? 'Weekly' : 'Daily'}</Button>)}<Button size="sm" variant="outline" onClick={() => setDay(todayIST())}>Today</Button>{planner && <Button size="sm" onClick={() => { setNewDate(view === 'month' ? (day.startsWith(first.slice(0, 7)) ? day : first) : day); setOpenSlot('new'); }}><Plus className="size-4" />Add slot</Button>}</div>}>
      <div className="mb-3"><Legend /></div>
      {slots.isPending ? <Loading /> : slots.error ? <ErrorNote error={slots.error} /> : view === 'month' ?
        <div className="overflow-x-auto"><div className="grid min-w-[720px] grid-cols-7 gap-px rounded-md border border-border bg-border">
          {weekdayNames.map(w => <div key={w} className="bg-muted px-2 py-1 text-center text-[11px] font-semibold">{w}</div>)}
          {monthGrid(first).map((d, i) => <div key={d ?? `x${i}`} className={`min-h-24 bg-card p-1 ${d === todayIST() ? 'ring-2 ring-inset ring-primary' : ''}`}
            onDragOver={e => { if (planner && d) e.preventDefault(); }} onDrop={e => { const id = e.dataTransfer.getData('text/slot'); if (d && id) void move(id, d); }}>
            {d && <><div className="mb-1 flex items-center justify-between"><button type="button" className="text-[11px] font-semibold text-muted-foreground hover:underline" onClick={() => { setDay(d); setView('day'); }}>{Number(d.slice(8))}</button>
              {planner && <button type="button" aria-label={`Add slot on ${d}`} className="text-muted-foreground hover:text-foreground" onClick={() => { setNewDate(d); setOpenSlot('new'); }}><Plus className="size-3" /></button>}</div>
              <div className="grid gap-0.5">{(slots.data ?? []).filter(s => s.slot_date === d).map(s => <Chip key={s.id} s={s} />)}
                {loose.filter(p => istDay(p.scheduled_at) === d).map(p => <button type="button" key={p.id} onClick={() => setOpenPost(p)} className="truncate rounded border border-dashed border-border px-1.5 py-0.5 text-left text-[11px]">{p.title}</button>)}</div></>}
          </div>)}
        </div></div>
        : view === 'week' ? <div className="grid gap-3 md:grid-cols-7">{weekDays(day).map(d => <div key={d} className="rounded-md border border-border p-2"
            onDragOver={e => { if (planner) e.preventDefault(); }} onDrop={e => { const id = e.dataTransfer.getData('text/slot'); if (id) void move(id, d); }}>
            <p className={`mb-2 text-xs font-semibold ${d === todayIST() ? 'text-primary' : ''}`}>{weekdayNames[weekdayMon(d)]} {Number(d.slice(8))}</p>
            <SlotCards slots={(slots.data ?? []).filter(s => s.slot_date === d)} postsBySlot={postsBySlot} onOpen={setOpenSlot} planner={planner} />
          </div>)}</div>
        : <DayView day={day} slots={slots.data ?? []} postsBySlot={postsBySlot} loose={loose.filter(p => istDay(p.scheduled_at) === day)} onOpenSlot={setOpenSlot} onOpenPost={setOpenPost} />}
    </Panel>
    {openSlot && <SlotDialog slot={openSlot === 'new' ? null : openSlot} date={newDate} access={access} uid={uid} posts={openSlot === 'new' ? [] : postsBySlot.get(openSlot.id) ?? []} onOpenPost={p => { setOpenSlot(null); setOpenPost(p); }} onClose={() => setOpenSlot(null)} />}
    {openPost && <PostDetail post={openPost} access={access} uid={uid} isAdmin={isAdmin} onClose={() => setOpenPost(null)} />}
    {planner && <WeeklyPattern month={first} />}
  </div>;
}

function SlotCards({ slots, postsBySlot, onOpen, planner }: { slots: Slot[]; postsBySlot: Map<string, Post[]>; onOpen: (s: Slot) => void; planner: boolean }) {
  const people = usePeople();
  if (!slots.length) return <p className="text-[11px] text-muted-foreground">No slots</p>;
  return <div className="grid gap-2">{slots.map(s => { const st = slotStatus(postsBySlot.get(s.id) ?? []); return <button type="button" key={s.id} draggable={planner} onDragStart={e => e.dataTransfer.setData('text/slot', s.id)} onClick={() => onOpen(s)} className="rounded-md border border-border p-2 text-left text-xs hover:bg-muted/40" style={{ borderLeft: `4px solid ${slotColor[st]}` }}>
    <p className="font-semibold">{s.slot_time?.slice(0, 5) ?? '—'} · {categoryLabel(s.category)}</p>{s.title && <p>{s.title}</p>}
    <p className="text-muted-foreground">{s.platforms.map(platformLabel).join(', ') || 'No platform'}</p>
    <p className="text-muted-foreground">{s.assigned_to ? people.data?.get(s.assigned_to)?.name ?? 'Assigned' : 'Not assigned'}</p>
    <p className="mt-1 font-medium" style={{ color: slotColor[st] }}>{slotStatusLabels[st]}</p></button>; })}</div>;
}

function DayView({ day, slots, postsBySlot, loose, onOpenSlot, onOpenPost }: { day: string; slots: Slot[]; postsBySlot: Map<string, Post[]>; loose: Post[]; onOpenSlot: (s: Slot) => void; onOpenPost: (p: Post) => void }) {
  const today = slots.filter(s => s.slot_date === day);
  const all = [...today.flatMap(s => postsBySlot.get(s.id) ?? []), ...loose];
  return <div className="grid gap-4 md:grid-cols-[1fr_1.2fr]">
    <div><p className="mb-2 text-sm font-semibold">Slots</p><SlotCards slots={today} postsBySlot={postsBySlot} onOpen={onOpenSlot} planner={false} /></div>
    <div><p className="mb-2 text-sm font-semibold">Posts for this day</p>{!all.length ? <Empty>No posts for this day yet.</Empty> : <ul className="grid gap-2">{all.map(p => <li key={p.id}><button type="button" onClick={() => onOpenPost(p)} className="w-full rounded-md border border-border p-3 text-left text-sm hover:bg-muted/40">
      <div className="flex items-center justify-between gap-2"><b>{p.title}</b><StatusTag status={p.status} /></div><p className="text-xs text-muted-foreground">{p.code} · {dateTime(p.scheduled_at)} · {p.platforms.map(platformLabel).join(', ')}</p>
      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{p.caption}</p></button></li>)}</ul>}</div>
  </div>;
}

function MonthPlanPanel({ month, access }: { month: string; access: MarketingAccess }) {
  const qc = useQueryClient();
  const plan = useQuery({ queryKey: ['mkt', 'plan', month], queryFn: async () => { const { data, error } = await supabase.from('mkt_month_plans').select('*').eq('month', month).maybeSingle(); if (error) throw error; return data as MonthPlan | null; } });
  const [v, setV] = useState({ theme: '', goals: ['', '', '', '', ''], notes: '' }); const [err, setErr] = useState<unknown>(null);
  useEffect(() => { const p = plan.data; setV({ theme: p?.theme ?? '', goals: [0, 1, 2, 3, 4].map(i => p?.weekly_goals[i] ?? ''), notes: p?.notes ?? '' }); }, [plan.data]);
  const locked = Boolean(plan.data?.locked); const canEdit = canPlanCalendar(access) && !locked;
  const save = async () => { setErr(null); const row = { month, theme: v.theme, weekly_goals: v.goals.map(g => g.trim()).filter(Boolean), notes: v.notes };
    const { error } = plan.data ? await supabase.from('mkt_month_plans').update({ theme: row.theme, weekly_goals: row.weekly_goals, notes: row.notes }).eq('month', month) : await supabase.from('mkt_month_plans').insert(row);
    if (error) setErr(error); else { toast.success('Monthly plan saved.'); void qc.invalidateQueries({ queryKey: ['mkt', 'plan', month] }); } };
  const lock = async (l: boolean) => { setErr(null); if (l && canEdit) await save(); const { error } = await supabase.rpc('mkt_month_lock', { _month: month, _lock: l }); if (error) setErr(error); else { toast.success(l ? 'Month finalised and locked.' : 'Month unlocked for changes.'); void qc.invalidateQueries({ queryKey: ['mkt', 'plan', month] }); } };
  return <Panel title={<span className="flex items-center gap-2">Monthly scope · {monthName(month)} {locked && <Pill tone="info"><Lock className="mr-1 size-3" />Finalised</Pill>}</span>}
    actions={canPlanCalendar(access) ? (locked ? <Button size="sm" variant="outline" onClick={() => void lock(false)}><LockOpen className="size-4" />Unlock</Button> : <Button size="sm" onClick={() => void lock(true)}><Lock className="size-4" />Finalise & lock</Button>) : undefined}>
    {plan.isPending ? <Loading /> : <div className="grid gap-3">
      <Field label="Theme of the month"><input className={inputCls} disabled={!canEdit} value={v.theme} onChange={e => setV({ ...v, theme: e.target.value })} placeholder="e.g. Funding season — success stories" /></Field>
      <div className="grid gap-2 sm:grid-cols-5">{v.goals.map((g, i) => <Field key={i} label={`Week ${i + 1} goal`}><input className={inputCls} disabled={!canEdit} value={g} onChange={e => setV({ ...v, goals: v.goals.map((x, j) => (j === i ? e.target.value : x)) })} /></Field>)}</div>
      <Field label="Notes for the team"><textarea className={areaCls} disabled={!canEdit} value={v.notes} onChange={e => setV({ ...v, notes: e.target.value })} /></Field>
      {canEdit && <Button className="justify-self-start" size="sm" variant="outline" onClick={() => void save()}>Save plan</Button>}
      {locked && <p className="text-xs text-muted-foreground">The plan is finalised. The Marketing Manager or Administrator can still move or edit single slots.</p>}
      <ErrorNote error={err} /></div>}
  </Panel>;
}

/** Fill the month with slots from a weekly pattern (e.g. Monday = Case study, Wednesday = Service highlight, Friday = Reel). */
function WeeklyPattern({ month }: { month: string }) {
  const qc = useQueryClient();
  const [pattern, setPattern] = useState<string[]>(['case_study', '', 'service_highlight', '', 'reel', '', '']);
  const [time, setTime] = useState('10:00'); const [plats, setPlats] = useState<string[]>(['instagram', 'facebook']); const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null);
  async function fill() {
    setBusy(true); setErr(null);
    const end = addDays(month, daysInMonth(month) - 1);
    const { data: existing, error: e1 } = await supabase.from('mkt_content_slots').select('slot_date,category').gte('slot_date', month).lte('slot_date', end);
    if (e1) { setErr(e1); setBusy(false); return; }
    const have = new Set((existing ?? []).map(x => `${x.slot_date}|${x.category}`));
    const rows = Array.from({ length: daysInMonth(month) }, (_, i) => addDays(month, i)).flatMap(d => { const c = pattern[weekdayMon(d)]; return c && !have.has(`${d}|${c}`) ? [{ slot_date: d, slot_time: time, category: c, platforms: plats }] : []; });
    if (!rows.length) { toast.info('Every slot in this pattern already exists.'); setBusy(false); return; }
    const { error } = await supabase.from('mkt_content_slots').insert(rows); setBusy(false);
    if (error) setErr(error); else { toast.success(`${rows.length} slots added for ${monthName(month)}.`); void qc.invalidateQueries({ queryKey: ['mkt'] }); }
  }
  return <Panel title="Weekly content pattern">
    <p className="mb-3 text-sm text-muted-foreground">Choose what goes out on each weekday, then fill the whole month in one click. Days that already have the same kind of slot are skipped.</p>
    <div className="grid gap-2 sm:grid-cols-7">{weekdayNames.map((w, i) => <Field key={w} label={w}><select className={inputCls} value={pattern[i]} onChange={e => setPattern(pattern.map((x, j) => (j === i ? e.target.value : x)))}><option value="">Nothing</option>{slotCategories.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}</select></Field>)}</div>
    <div className="mt-3 flex flex-wrap items-end gap-3"><Field label="Time"><input type="time" className={inputCls} value={time} onChange={e => setTime(e.target.value)} /></Field>
      <div className="flex flex-wrap gap-2">{platforms.map(p => <label key={p.key} className="flex items-center gap-1 text-xs"><input type="checkbox" checked={plats.includes(p.key)} onChange={() => setPlats(plats.includes(p.key) ? plats.filter(x => x !== p.key) : [...plats, p.key])} />{p.label}</label>)}</div>
      <Button disabled={busy} onClick={() => void fill()}><Wand2 className="size-4" />{busy ? 'Adding…' : `Fill ${monthName(month)}`}</Button></div>
    <ErrorNote error={err} />
  </Panel>;
}

function SlotDialog({ slot, date, access, uid, posts, onOpenPost, onClose }: { slot: Slot | null; date: string; access: MarketingAccess; uid: string; posts: Post[]; onOpenPost: (p: Post) => void; onClose: () => void }) {
  const qc = useQueryClient(); const people = usePeople();
  const planner = canPlanCalendar(access);
  const [v, setV] = useState({ slot_date: slot?.slot_date ?? date, slot_time: slot?.slot_time?.slice(0, 5) ?? '10:00', category: slot?.category ?? 'post', title: slot?.title ?? '', platforms: slot?.platforms ?? ['instagram', 'facebook'], assigned_to: slot?.assigned_to ?? '', notes: slot?.notes ?? '' });
  const [err, setErr] = useState<unknown>(null); const [composing, setComposing] = useState(false);
  const done = (msg: string) => { toast.success(msg); void qc.invalidateQueries({ queryKey: ['mkt'] }); onClose(); };
  const save = async () => { setErr(null); const row = { ...v, slot_time: v.slot_time || null, assigned_to: v.assigned_to || null };
    const { error } = slot ? await supabase.from('mkt_content_slots').update(row).eq('id', slot.id) : await supabase.from('mkt_content_slots').insert(row); if (error) setErr(error); else done('Slot saved.'); };
  const claim = async (c: boolean) => { const { error } = await supabase.rpc('mkt_slot_claim', { _slot: slot!.id, _claim: c }); if (error) setErr(error); else done(c ? 'Slot claimed — it is yours to make.' : 'Slot released.'); };
  const del = async () => { if (!window.confirm('Delete this slot?')) return; const { error } = await supabase.from('mkt_content_slots').delete().eq('id', slot!.id); if (error) setErr(error); else done('Slot deleted.'); };
  if (composing && slot) return <Composer start={{ slotId: slot.id, title: slot.title || categoryLabel(slot.category), platforms: slot.platforms }} onClose={() => { setComposing(false); onClose(); }} />;
  const team = [...(people.data?.values() ?? [])];
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}><DialogContent className="dash-shell max-h-[92vh] max-w-xl overflow-y-auto"><DialogHeader><DialogTitle>{slot ? `${shortDate(slot.slot_date)} · ${categoryLabel(slot.category)}` : 'New content slot'}</DialogTitle></DialogHeader>
    <div className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-3"><Field label="Date"><input type="date" disabled={!planner} className={inputCls} value={v.slot_date} onChange={e => setV({ ...v, slot_date: e.target.value })} /></Field><Field label="Time"><input type="time" disabled={!planner} className={inputCls} value={v.slot_time} onChange={e => setV({ ...v, slot_time: e.target.value })} /></Field>
        <Field label="Content type"><select disabled={!planner} className={inputCls} value={v.category} onChange={e => setV({ ...v, category: e.target.value })}>{slotCategories.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}</select></Field></div>
      <Field label="Topic / brief"><input disabled={!planner} className={inputCls} value={v.title} onChange={e => setV({ ...v, title: e.target.value })} placeholder="e.g. Case study: Patna startup got seed funding" /></Field>
      <div className="flex flex-wrap gap-2">{platforms.map(p => <label key={p.key} className="flex items-center gap-1 text-xs"><input type="checkbox" disabled={!planner} checked={v.platforms.includes(p.key)} onChange={() => setV({ ...v, platforms: v.platforms.includes(p.key) ? v.platforms.filter(x => x !== p.key) : [...v.platforms, p.key] })} />{p.label}</label>)}</div>
      <Field label="Assigned designer / writer"><select disabled={!planner} className={inputCls} value={v.assigned_to} onChange={e => setV({ ...v, assigned_to: e.target.value })}><option value="">Not assigned</option>{team.map(p => <option key={p.user_id} value={p.user_id}>{p.name} · {p.role}</option>)}</select></Field>
      <Field label="Notes"><textarea disabled={!planner} className={areaCls} value={v.notes} onChange={e => setV({ ...v, notes: e.target.value })} /></Field>
      {slot && <div><p className="mb-1 text-sm font-semibold">Posts in this slot</p>{!posts.length ? <p className="text-sm text-muted-foreground">No post yet.</p> : <ul className="grid gap-1">{posts.map(p => <li key={p.id}><button type="button" className="flex w-full items-center justify-between gap-2 rounded border border-border px-2 py-1 text-left text-sm hover:bg-muted/40" onClick={() => onOpenPost(p)}><span>{p.code} · {p.title}</span><StatusTag status={p.status} /></button></li>)}</ul>}</div>}
      <ErrorNote error={err} />
      <div className="flex flex-wrap justify-between gap-2"><div className="flex flex-wrap gap-2">
        {slot && access.team && <Button onClick={() => setComposing(true)}><Plus className="size-4" />Create post for this slot</Button>}
        {slot && canClaimSlots(access) && !slot.assigned_to && <Button variant="outline" onClick={() => void claim(true)}>Claim this slot</Button>}
        {slot && slot.assigned_to === uid && <Button variant="outline" onClick={() => void claim(false)}>Release</Button>}
        {slot && planner && <Button variant="ghost" onClick={() => void del()}><Trash2 className="size-4" />Delete</Button>}</div>
        <div className="flex gap-2"><Button variant="outline" onClick={onClose}>Close</Button>{planner && <Button onClick={() => void save()}>Save slot</Button>}</div></div>
    </div></DialogContent></Dialog>;
}
