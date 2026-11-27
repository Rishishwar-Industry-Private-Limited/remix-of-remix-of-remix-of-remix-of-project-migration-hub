// Sales "My contacts": own contact book with own categories, plus the contacts of the person's own leads.
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, Pencil, Phone, Plus, Tags, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { areaCls, Empty, ErrorNote, Field, inputCls, Loading, Panel, Table, Td } from '@/components/work/common';
import { CATEGORY_COLORS, SUGGESTED_CATEGORIES, categoryColorVar, categoryNameProblem, contactSchema, filterContacts, mergeContacts, whatsappChatUrl, type CategoryColor, type ContactFilter, type ContactRow, type LeadCustomer, type LeadRef } from '@/lib/crm/my-contacts';

type Category = { id: string; name: string; color: string };
const KEY = ['crm', 'my-contacts'] as const;
const dot = (color: string) => <span aria-hidden className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: categoryColorVar[color as CategoryColor] ?? categoryColorVar.grey }} />;

export function MyContacts({ userId, leads, customers }: { userId: string; leads: LeadRef[]; customers: LeadCustomer[] }) {
  const qc = useQueryClient();
  const data = useQuery({ queryKey: KEY, queryFn: async () => {
    const [c, m, t] = await Promise.all([
      supabase.from('crm_contact_categories').select('id, name, color').order('name'),
      supabase.from('crm_my_contacts').select('id, full_name, phone, email, company, city, notes, category_id, created_at').order('full_name').limit(5000),
      supabase.from('crm_lead_contact_tags').select('customer_id, category_id'),
    ]);
    if (c.error) throw c.error; if (m.error) throw m.error; if (t.error) throw t.error;
    return { categories: c.data as Category[], own: m.data, tags: t.data };
  } });
  const [filter, setFilter] = useState<ContactFilter>({ search: '', category: '', source: 'all' });
  const [editing, setEditing] = useState<ContactRow | 'new' | null>(null); const [managing, setManaging] = useState(false);
  const rows = useMemo(() => data.data ? mergeContacts(data.data.own, customers, leads, data.data.tags, userId) : [], [data.data, customers, leads, userId]);
  const shown = filterContacts(rows, filter);
  const cats = data.data?.categories ?? [];
  const catOf = (id: string | null) => cats.find(c => c.id === id);
  const refresh = () => qc.invalidateQueries({ queryKey: KEY });

  const setCategory = async (r: ContactRow, categoryId: string) => {
    const id = categoryId || null;
    const { error } = r.source === 'mine'
      ? await supabase.from('crm_my_contacts').update({ category_id: id }).eq('id', r.id)
      : id ? await supabase.from('crm_lead_contact_tags').upsert({ owner_id: userId, customer_id: r.id, category_id: id }, { onConflict: 'owner_id,customer_id' })
        : await supabase.from('crm_lead_contact_tags').delete().eq('owner_id', userId).eq('customer_id', r.id);
    if (error) toast.error(error.message); else void refresh();
  };
  const remove = async (r: ContactRow) => {
    if (!window.confirm(`Delete ${r.name} from your contacts?`)) return;
    const { error } = await supabase.from('crm_my_contacts').delete().eq('id', r.id);
    if (error) toast.error(error.message); else { toast.success('Contact deleted.'); void refresh(); }
  };

  const count = (cat: string) => rows.filter(r => (cat === 'none' ? !r.categoryId : r.categoryId === cat)).length;
  const chip = (key: string, label: React.ReactNode, n: number) => <button key={key || 'all'} type="button" aria-pressed={filter.category === key} onClick={() => setFilter(f => ({ ...f, category: key }))}
    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${filter.category === key ? 'border-primary bg-primary/10 text-foreground' : 'border-border text-muted-foreground'}`}>{label}<span className="tabular-nums opacity-70">{n}</span></button>;

  return <Panel title="My contacts" actions={<><Button size="sm" variant="outline" onClick={() => setManaging(true)}><Tags className="size-4" />Categories</Button><Button size="sm" onClick={() => setEditing('new')}><Plus className="size-4" />Add contact</Button></>}>
    <p className="mb-3 text-sm text-muted-foreground">Your own contact book and the contacts of your leads, in one place. Categories are yours only — make and remove them any time. Nobody else sees your own contacts.</p>
    {data.isPending ? <Loading /> : data.error ? <ErrorNote error={data.error} /> : <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" aria-label="Search contacts" className={`${inputCls} max-w-xs`} placeholder="Search name, mobile, company, lead…" value={filter.search} onChange={e => setFilter(f => ({ ...f, search: e.target.value }))} />
        <div role="group" aria-label="Show" className="inline-flex rounded-md border border-border p-0.5 text-xs">{([['all', 'All'], ['mine', 'My contacts'], ['lead', 'From my leads']] as const).map(([k, l]) =>
          <button key={k} type="button" aria-pressed={filter.source === k} onClick={() => setFilter(f => ({ ...f, source: k }))} className={`rounded px-2.5 py-1 font-semibold ${filter.source === k ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'}`}>{l}</button>)}</div>
      </div>
      <div className="flex flex-wrap gap-2">{chip('', 'All categories', rows.length)}{cats.map(c => chip(c.id, <>{dot(c.color)}{c.name}</>, count(c.id)))}{chip('none', 'No category', count('none'))}</div>
      {!shown.length ? <Empty>{rows.length ? 'No contact matches.' : 'No contacts yet. Add your first contact — contacts of your leads appear here by themselves.'}</Empty> :
        <Table head={['Name', 'Mobile / email', 'Category', 'From', '']} exportName="my-contacts">{shown.map(r => { const c = catOf(r.categoryId); const wa = whatsappChatUrl(r.phone); return <tr key={r.key}>
          <Td><b>{r.name}</b>{(r.company || r.city) && <span className="block text-xs text-muted-foreground">{[r.company, r.city].filter(Boolean).join(' · ')}</span>}{r.notes && <span className="block max-w-64 truncate text-xs text-muted-foreground">{r.notes}</span>}</Td>
          <Td className="text-xs">{r.phone && <a className="block font-medium tabular-nums hover:underline" href={`tel:${r.phone}`}>{r.phone}</a>}{r.email}</Td>
          <Td><span className="flex items-center gap-1.5">{c && dot(c.color)}<select aria-label={`Category for ${r.name}`} className={`${inputCls} h-8 min-w-32 text-xs`} value={r.categoryId ?? ''} onChange={e => void setCategory(r, e.target.value)}><option value="">No category</option>{cats.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}</select></span></Td>
          <Td className="text-xs">{r.source === 'mine' ? 'My contact' : 'Lead'}{r.leads.length > 0 && <span className="block text-muted-foreground">{r.leads.map(l => `${l.title} (${l.stage})`).join(', ')}</span>}</Td>
          <Td><span className="flex gap-1">{r.phone && <Button asChild size="icon" variant="ghost" aria-label={`Call ${r.name}`}><a href={`tel:${r.phone}`}><Phone className="size-4" /></a></Button>}
            {wa && <Button asChild size="icon" variant="ghost" aria-label={`WhatsApp ${r.name}`}><a href={wa} target="_blank" rel="noreferrer"><MessageCircle className="size-4" /></a></Button>}
            {r.source === 'mine' && <><Button size="icon" variant="ghost" aria-label={`Edit ${r.name}`} onClick={() => setEditing(r)}><Pencil className="size-4" /></Button><Button size="icon" variant="ghost" aria-label={`Delete ${r.name}`} onClick={() => void remove(r)}><Trash2 className="size-4" /></Button></>}</span></Td>
        </tr>; })}</Table>}
    </div>}
    {editing && <ContactForm contact={editing === 'new' ? null : editing} categories={cats} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void refresh(); }} />}
    {managing && <CategoryManager categories={cats} counts={Object.fromEntries(cats.map(c => [c.id, count(c.id)]))} onClose={() => setManaging(false)} onChanged={() => void refresh()} onRemoved={id => setFilter(f => (f.category === id ? { ...f, category: '' } : f))} />}
  </Panel>;
}

function ContactForm({ contact, categories, onClose, onSaved }: { contact: ContactRow | null; categories: Category[]; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState({ full_name: contact?.name ?? '', phone: contact?.phone ?? '', email: contact?.email ?? '', company: contact?.company ?? '', city: contact?.city ?? '', notes: contact?.notes ?? '', category_id: contact?.categoryId ?? '' });
  const [err, setErr] = useState<unknown>(null); const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null);
    const parsed = contactSchema.safeParse({ ...v, category_id: v.category_id || null });
    if (!parsed.success) { setErr(new Error(parsed.error.issues[0]?.message ?? 'Check the details.')); return; }
    setBusy(true);
    const { error } = contact ? await supabase.from('crm_my_contacts').update(parsed.data).eq('id', contact.id) : await supabase.from('crm_my_contacts').insert(parsed.data);
    setBusy(false);
    if (error) setErr(error); else { toast.success(contact ? 'Contact updated.' : 'Contact added.'); onSaved(); }
  };
  const f = (k: keyof typeof v, label: string, type = 'text') => <Field label={label}><input type={type} className={inputCls} value={v[k]} onChange={e => setV({ ...v, [k]: e.target.value })} /></Field>;
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}><DialogContent className="dash-shell max-w-lg"><DialogHeader><DialogTitle>{contact ? `Edit ${contact.name}` : 'Add contact'}</DialogTitle></DialogHeader>
    <form className="grid gap-3" onSubmit={e => void save(e)}>
      {f('full_name', 'Name')}
      <div className="grid gap-3 sm:grid-cols-2">{f('phone', 'Mobile', 'tel')}{f('email', 'Email', 'email')}{f('company', 'Company')}{f('city', 'City')}</div>
      <Field label="Category"><select className={inputCls} value={v.category_id} onChange={e => setV({ ...v, category_id: e.target.value })}><option value="">No category</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      <Field label="Notes"><textarea className={areaCls} maxLength={1000} value={v.notes} onChange={e => setV({ ...v, notes: e.target.value })} /></Field>
      <ErrorNote error={err} />
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button></div>
    </form></DialogContent></Dialog>;
}

function CategoryManager({ categories, counts, onClose, onChanged, onRemoved }: { categories: Category[]; counts: Record<string, number>; onClose: () => void; onChanged: () => void; onRemoved: (id: string) => void }) {
  const [name, setName] = useState(''); const [color, setColor] = useState<CategoryColor>('blue'); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const add = async (n: string, c: CategoryColor = color) => {
    const problem = categoryNameProblem(n, categories.map(x => x.name)); if (problem) { setErr(problem); return; }
    setBusy(true); setErr('');
    const { error } = await supabase.from('crm_contact_categories').insert({ name: n.trim(), color: c });
    setBusy(false);
    if (error) setErr(error.message); else { setName(''); onChanged(); }
  };
  const remove = async (c: Category) => {
    if (!window.confirm(`Remove the category "${c.name}"? Its ${counts[c.id] ?? 0} contact(s) stay, just without a category.`)) return;
    const { error } = await supabase.from('crm_contact_categories').delete().eq('id', c.id);
    if (error) setErr(error.message); else { onRemoved(c.id); onChanged(); toast.success('Category removed.'); }
  };
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}><DialogContent className="dash-shell max-w-md"><DialogHeader><DialogTitle>My categories</DialogTitle></DialogHeader>
    {categories.length ? <ul className="grid gap-1">{categories.map(c => <li key={c.id} className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm"><span className="flex items-center gap-2">{dot(c.color)}{c.name}<span className="text-xs text-muted-foreground">{counts[c.id] ?? 0}</span></span>
      <Button size="icon" variant="ghost" aria-label={`Remove category ${c.name}`} onClick={() => void remove(c)}><X className="size-4" /></Button></li>)}</ul>
      : <div className="grid gap-2"><p className="text-sm text-muted-foreground">No categories yet. Tap one to add it, or write your own.</p><div className="flex flex-wrap gap-2">{SUGGESTED_CATEGORIES.map((s, i) => <Button key={s} size="sm" variant="outline" disabled={busy} onClick={() => void add(s, CATEGORY_COLORS[i % CATEGORY_COLORS.length])}>+ {s}</Button>)}</div></div>}
    <form className="grid gap-2" onSubmit={e => { e.preventDefault(); void add(name); }}>
      <div className="flex gap-2"><input aria-label="New category name" className={inputCls} maxLength={40} placeholder="New category, e.g. College contacts" value={name} onChange={e => setName(e.target.value)} />
        <select aria-label="Colour" className={`${inputCls} w-28`} value={color} onChange={e => setColor(e.target.value as CategoryColor)}>{CATEGORY_COLORS.map(c => <option key={c} value={c}>{c[0]!.toUpperCase() + c.slice(1)}</option>)}</select>
        <Button disabled={busy || !name.trim()}><Plus className="size-4" />Add</Button></div>
      {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
    </form>
    <div className="flex justify-end"><Button variant="outline" onClick={onClose}>Done</Button></div>
  </DialogContent></Dialog>;
}
