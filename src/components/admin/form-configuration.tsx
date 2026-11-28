import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Plus, Save, Trash2, Users, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { departments, draftsKey, eligibleJuryStaff, formDraftSchema, initialFormDrafts, validateDraft, type FormDraft } from '@/lib/forms/configuration';
const selectClass = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm';

function useDrafts(uid: string) {
 const [drafts, setDrafts] = useState(initialFormDrafts);
 const [ready, setReady] = useState(false);
 useEffect(() => {
  setReady(false); setDrafts(initialFormDrafts());
  if (!uid) return;
  try { const raw = localStorage.getItem(draftsKey(uid)); if (raw) { const parsed = formDraftSchema.array().safeParse(JSON.parse(raw)); if (parsed.success) setDrafts(parsed.data); } } catch { toast.error('Saved drafts could not be opened.'); }
  setReady(true);
 }, [uid]);
 const save = (next: FormDraft[]) => {
  if (!uid || !ready) return false;
  try { localStorage.setItem(draftsKey(uid), JSON.stringify(next)); setDrafts(next); toast.success('Draft saved on this device.'); return true; } catch { toast.error('Draft could not be saved.'); return false; }
 };
 return { drafts, save, ready };
}

export function FormConfiguration({ uid: providedUid = '', juryOnly = false }: { uid?: string; juryOnly?: boolean }) {
 const [uid, setUid] = useState(providedUid);
 useEffect(() => { if (providedUid) { setUid(providedUid); return; } void supabase.auth.getUser().then(r => setUid(r.data.user?.id ?? '')); }, [providedUid]);
 const { drafts, save, ready } = useDrafts(uid);
 const [selected, setSelected] = useState('');
 const [editing, setEditing] = useState<FormDraft | null>(null);
 const [search, setSearch] = useState('');
 const [staffDepartment, setStaffDepartment] = useState('');
 const staffQuery = useQuery({ queryKey: ['admin-dept-staff'], enabled: Boolean(uid), queryFn: async () => { const r = await supabase.rpc('admin_department_staff'); if (r.error) throw r.error; return r.data; } });
 const staff = eligibleJuryStaff(staffQuery.data ?? []);
 const shownStaff = staff.filter(s => (!staffDepartment || s.department.toLowerCase() === staffDepartment.toLowerCase()) && `${s.full_name} ${s.department}`.toLowerCase().includes(search.toLowerCase()));
 const form = editing;
 const choose = (draft: FormDraft) => { setSelected(draft.id); setEditing(structuredClone(draft)); };
 const update = (patch: Partial<FormDraft>) => setEditing(old => old ? { ...old, ...patch } : old);
 const saveForm = () => {
  if (!form) return;
  if (staffQuery.isPending || staffQuery.isError) { toast.error('Load the company staff list before saving.'); return; }
  const error = validateDraft(form, staff); if (error) { toast.error(error); return; }
  const next = drafts.some(d => d.id === form.id) ? drafts.map(d => d.id === form.id ? form : d) : [...drafts, form];
  save(next);
 };
 const moveStage = (index: number, direction: number) => {
  if (!form) return; const next = [...form.stages]; const target = index + direction; const a = next[index]; const b = next[target]; if (!a || !b) return; next[index] = b; next[target] = a; update({ stages: next });
 };
 if (!ready) return <p className="text-sm text-muted-foreground">Opening drafts…</p>;
 return <div className="min-w-0 space-y-6">
  <header className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-bold">{juryOnly ? 'My Juries' : 'Create & Modify Forms'}</h2>{!juryOnly && <Button onClick={() => choose({ id: crypto.randomUUID(), name: 'New application form', source: 'custom', department: 'Sales', juryRequired: false, evaluationRequired: false, fields: [], stages: [], jury: [] })}><Plus className="size-4" />Create form draft</Button>}</header>
  <p role="status" className="border-l-4 border-primary bg-muted p-3 text-sm">Draft only · Saved on this device. Public forms, routing and approval permissions remain unchanged until database activation.</p>
  <div className="grid min-w-0 gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
   <nav aria-label="Application forms" className="space-y-1">{drafts.filter(d => !juryOnly || d.source !== 'education').map(d => <Button key={d.id} variant={selected === d.id ? 'secondary' : 'ghost'} className="h-auto w-full justify-start whitespace-normal py-3 text-left" onClick={() => choose(d)}>{juryOnly ? <Users className="size-4 shrink-0" /> : <FileText className="size-4 shrink-0" />}{d.name}</Button>)}</nav>
   {!form ? <p className="py-8 text-sm text-muted-foreground">Select an application.</p> : <section className="min-w-0 space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="break-words text-lg font-semibold">{form.name}</h3><Button onClick={saveForm}><Save className="size-4" />Save draft</Button></div>
    {!juryOnly && <>
     <div className="grid gap-4 sm:grid-cols-2"><label className="grid gap-2 text-sm">Form name<Input value={form.name} maxLength={120} onChange={e => update({ name: e.target.value })} /></label><label className="grid gap-2 text-sm">Submit to department<select className={selectClass} value={form.department} onChange={e => update({ department: e.target.value })}>{departments.map(d => <option key={d}>{d}</option>)}</select></label></div>
     {form.source === 'education' ? <p className="text-sm text-muted-foreground">Education Support · No jury pitching or evaluation stages. Existing exam access stays unchanged.</p> : <div className="flex flex-wrap gap-5"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.evaluationRequired} onChange={e => update({ evaluationRequired: e.target.checked })} />Evaluation required</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.juryRequired} onChange={e => update({ juryRequired: e.target.checked })} />Jury pitch required</label></div>}
     <div className="space-y-3 border-t border-border pt-4"><div className="flex items-center justify-between"><h4 className="font-semibold">Form fields</h4><Button variant="outline" size="sm" onClick={() => update({ fields: [...form.fields, { id: crypto.randomUUID(), label: 'New field', type: 'text', required: false, options: '' }] })}><Plus className="size-4" />Add field</Button></div>{form.source !== 'custom' && <p className="text-xs text-muted-foreground">Existing form fields stay unchanged; these are proposed additions.</p>}{form.fields.map((f, index) => <div key={f.id} className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_140px_auto_auto]"><Input aria-label={`Field ${index + 1} label`} value={f.label} onChange={e => update({ fields: form.fields.map(x => x.id === f.id ? { ...x, label: e.target.value } : x) })} /><select aria-label={`Field ${index + 1} type`} className={selectClass} value={f.type} onChange={e => update({ fields: form.fields.map(x => x.id === f.id ? { ...x, type: e.target.value as typeof f.type } : x) })}>{['text', 'email', 'tel', 'number', 'date', 'textarea', 'select', 'file'].map(t => <option key={t}>{t}</option>)}</select><label className="flex gap-2 text-sm"><input type="checkbox" checked={f.required} onChange={e => update({ fields: form.fields.map(x => x.id === f.id ? { ...x, required: e.target.checked } : x) })} />Required</label><Button variant="ghost" size="icon" aria-label={`Remove field ${index + 1}`} onClick={() => update({ fields: form.fields.filter(x => x.id !== f.id) })}><Trash2 className="size-4" /></Button>{f.type === 'select' && <Input aria-label={`Field ${index + 1} choices`} placeholder="Choices, comma separated" value={f.options} onChange={e => update({ fields: form.fields.map(x => x.id === f.id ? { ...x, options: e.target.value } : x) })} />}</div>)}</div>
     <div className="space-y-4 border-t border-border pt-4"><div className="flex items-center justify-between"><h4 className="font-semibold">Stages & approvals</h4><Button variant="outline" size="sm" onClick={() => update({ stages: [...form.stages, { id: crypto.randomUUID(), name: 'Review', kind: 'review', department: form.department, evaluator: '', approver: 'primary-admin' }] })}><Plus className="size-4" />Add stage</Button></div>{form.stages.map((s, index) => <div key={s.id} className="space-y-3 border-b border-border pb-4"><div className="flex items-center gap-2"><span className="text-sm tabular-nums">{index + 1}.</span><Input aria-label={`Stage ${index + 1} name`} value={s.name} onChange={e => update({ stages: form.stages.map(x => x.id === s.id ? { ...x, name: e.target.value } : x) })} /><Button variant="ghost" size="icon" aria-label={`Move stage ${index + 1} up`} disabled={index === 0} onClick={() => moveStage(index, -1)}><ArrowUp className="size-4" /></Button><Button variant="ghost" size="icon" aria-label={`Move stage ${index + 1} down`} disabled={index === form.stages.length - 1} onClick={() => moveStage(index, 1)}><ArrowDown className="size-4" /></Button><Button variant="ghost" size="icon" aria-label={`Remove stage ${index + 1}`} onClick={() => update({ stages: form.stages.filter(x => x.id !== s.id) })}><Trash2 className="size-4" /></Button></div><div className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1 text-xs">Stage type<select className={selectClass} value={s.kind} onChange={e => update({ stages: form.stages.map(x => x.id === s.id ? { ...x, kind: e.target.value as typeof s.kind } : x) })}>{(form.source === 'education' ? ['review', 'approval'] : ['review', 'evaluation', 'jury', 'approval']).map(k => <option key={k}>{k}</option>)}</select></label>
      <label className="grid gap-1 text-xs">Department<select className={selectClass} value={s.department} onChange={e => update({ stages: form.stages.map(x => x.id === s.id ? { ...x, department: e.target.value } : x) })}>{departments.map(d => <option key={d}>{d}</option>)}</select></label>
      <label className="grid gap-1 text-xs">Evaluator<select className={selectClass} value={s.evaluator} onChange={e => update({ stages: form.stages.map(x => x.id === s.id ? { ...x, evaluator: e.target.value } : x) })}><option value="">Not assigned</option>{staff.map(p => <option key={p.user_id} value={p.user_id}>{p.full_name} · {p.department}</option>)}</select></label>
      <label className="grid gap-1 text-xs">Approver<select className={selectClass} value={s.approver} onChange={e => update({ stages: form.stages.map(x => x.id === s.id ? { ...x, approver: e.target.value } : x) })}><option value="primary-admin">Primary Admin</option><option value="department-manager">Department manager / Sub-admin</option>{staff.map(p => <option key={p.user_id} value={p.user_id}>{p.full_name} · {p.department}</option>)}</select></label>
     </div></div>)}</div>
    </>}
    {form.source !== 'education' && <div className="space-y-3 border-t border-border pt-4"><h4 className="font-semibold">Company staff jury</h4><div className="grid gap-3 sm:grid-cols-2"><Input aria-label="Search company staff" placeholder="Search staff…" value={search} onChange={e => setSearch(e.target.value)} /><select aria-label="Jury staff department" className={selectClass} value={staffDepartment} onChange={e => setStaffDepartment(e.target.value)}><option value="">All departments</option>{[...new Set(staff.map(s => s.department))].map(d => <option key={d}>{d}</option>)}</select></div>{staffQuery.isPending ? <p className="text-sm">Loading company staff…</p> : staffQuery.isError ? <p role="alert" className="text-sm text-destructive">Company staff could not load. <Button variant="link" onClick={() => void staffQuery.refetch()}>Retry</Button></p> : shownStaff.length === 0 ? <p className="text-sm text-muted-foreground">No active company staff found.</p> : shownStaff.map(p => <label key={p.user_id} className="flex items-center gap-3 border-b border-border py-3 text-sm"><input type="checkbox" checked={form.jury.includes(p.user_id)} onChange={e => update({ jury: e.target.checked ? [...form.jury, p.user_id] : form.jury.filter(id => id !== p.user_id) })} /><span>{p.full_name}<span className="block text-xs text-muted-foreground">{p.department}</span></span></label>)}<p className="text-xs text-muted-foreground">{form.jury.length} selected · Draft panel membership</p></div>}
   </section>}
  </div>
 </div>;
}
