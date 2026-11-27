import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { LetterRecord } from "@/lib/letter-gard/rules";
import { categoryPath, childCategories, type LetterCategory } from "@/lib/letter-gard/categories";

const db = supabase as unknown as SupabaseClient;
type Category = LetterCategory;
type Numbering = { org_prefix: string; outgoing_code: string; incoming_code: string; reference_code: string };
const cleanCode = (v: string, max: number) => v.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, max);
const fail = (e: { code?: string; message: string }) => new Error(e.code === "42P01" ? "Letter settings setup is pending." : e.message);

function useCategories() {
  return useQuery({
    queryKey: ["letter-categories"], retry: false,
    queryFn: async () => { const { data, error } = await db.from("letter_gard_categories").select("id,name,code,active,parent_id").order("name"); if (error) throw fail(error); return (data ?? []) as Category[]; },
  });
}

export function CategoryField({ value }: { value: string }) {
  const q = useCategories();
  const [parent, setParent] = useState(value.split(' / ')[0] ?? 'General');
  const [child, setChild] = useState(value.split(' / ')[1] ?? '');
  const list = (q.data ?? []).filter((c) => c.active && !c.parent_id);
  const parentRow = list.find(c => c.name === parent);
  const children = childCategories(q.data ?? [], parentRow?.id ?? '');
  const names = list.some(c => c.name === parent) ? list.map(c => c.name) : [parent, ...list.map(c => c.name)];
  return (
    <div className="grid min-w-0 gap-1.5">
      <Label htmlFor="lg-category">Category</Label>
      <input type="hidden" name="category" value={categoryPath(parent, child)} />
      <select id="lg-category" value={parent} onChange={e => { setParent(e.target.value); setChild(''); }} required className="h-9 rounded-md border border-input bg-background px-3 text-sm">
        {(names.length ? names : ["General"]).map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
      <Label htmlFor="lg-subcategory">Subcategory</Label>
      <select id="lg-subcategory" value={child} onChange={e => setChild(e.target.value)} disabled={!parentRow} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
        <option value="">No subcategory</option>
        {child && !children.some(c => c.name === child) && <option value={child}>{child}</option>}
        {children.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
      </select>
    </div>
  );
}

export function LetterCategoriesAdmin() {
  const qc = useQueryClient(); const q = useCategories();
  const [name, setName] = useState(""); const [code, setCode] = useState("");
  const [parentId, setParentId] = useState('');
  const [subName, setSubName] = useState('');
  const [subCode, setSubCode] = useState('');
  const done = () => { void qc.invalidateQueries({ queryKey: ["letter-categories"] }); toast.success("Saved"); };
  const add = useMutation({ mutationFn: async () => { const { error } = await db.from("letter_gard_categories").insert({ name: name.trim(), code }); if (error) throw fail(error); }, onSuccess: () => { setName(""); setCode(""); done(); }, onError: (e: Error) => toast.error(e.message.includes("duplicate") ? "This category already exists" : e.message) });
  const update = useMutation({ mutationFn: async (c: Partial<Category> & { id: string }) => { const { id, ...rest } = c; const { error } = await db.from("letter_gard_categories").update(rest).eq("id", id); if (error) throw fail(error); }, onSuccess: done, onError: (e: Error) => toast.error(e.message) });
  const remove = useMutation({ mutationFn: async (id: string) => { const { error } = await db.from("letter_gard_categories").delete().eq("id", id); if (error) throw fail(error); }, onSuccess: done, onError: (e: Error) => toast.error(e.message) });
  const addChild = useMutation({ mutationFn: async () => {
    if (!parentId || !subName.trim()) throw new Error('Choose a category first');
    const { error } = await db.from('letter_gard_categories').insert({ parent_id: parentId, name: subName.trim(), code: subCode });
    if (error) throw fail(error);
  }, onSuccess: () => { setSubName(''); setSubCode(''); done(); }, onError: (e: Error) => toast.error(e.message) });
  return (
    <div className="space-y-5">
      <div><h3 className="font-semibold">Letter categories</h3><p className="text-sm text-muted-foreground">Letter numbers use two financial-year series chosen per letter: RIPL/2026-27/000001 or RBRD/2026-27/000001. Received letters add RCV/ in front (RCV/RIPL/2026-27/000001). Reference numbers: Department(3)/FY/Category(4)/Sub-category(1)/serial, e.g. HRD/2026-27/OFFE/L/000001.</p></div>
      <form className="flex flex-wrap items-end gap-3 rounded-lg border border-border p-4" onSubmit={(e) => { e.preventDefault(); if (name.trim()) add.mutate(); }}>
        <div className="grid gap-1.5"><Label htmlFor="lc-name">Category name</Label><Input id="lc-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required /></div>
        <div className="grid gap-1.5"><Label htmlFor="lc-code">Short code</Label><Input id="lc-code" value={code} onChange={(e) => setCode(cleanCode(e.target.value, 12))} placeholder="e.g. HR" className="w-32" /></div>
        <Button disabled={add.isPending}>Add category</Button>
      </form>
      <form className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); addChild.mutate(); }}>
        <div className="grid gap-1.5"><Label htmlFor="lc-parent">Parent category</Label><select id="lc-parent" required value={parentId} onChange={e => setParentId(e.target.value)} className="h-9 rounded-md border border-input bg-background px-3 text-sm"><option value="">Choose category</option>{(q.data ?? []).filter(c => !c.parent_id && c.active).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div className="grid gap-1.5"><Label htmlFor="lc-child">Subcategory name</Label><Input id="lc-child" required disabled={!parentId} value={subName} onChange={e => setSubName(e.target.value)} maxLength={80} /></div>
        <div className="grid gap-1.5"><Label htmlFor="lc-child-code">Subcategory code</Label><Input id="lc-child-code" disabled={!parentId} value={subCode} onChange={e => setSubCode(cleanCode(e.target.value, 12))} /></div>
        <Button className="self-end" disabled={!parentId || !subName.trim() || addChild.isPending}>Add subcategory</Button>
      </form>
      {q.isError ? <p className="text-sm text-muted-foreground">{q.error.message}</p> : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {(q.data ?? []).map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
              <div><p className="text-sm font-semibold">{c.parent_id ? `${q.data?.find(p => p.id === c.parent_id)?.name ?? ''} / ` : ''}{c.name}</p><p className="text-xs text-muted-foreground">Code: {c.code || "none"}{c.active ? "" : " · hidden"}</p></div>
              <div className="flex items-center gap-2">
                <Input aria-label={`Code for ${c.name}`} defaultValue={c.code} className="h-8 w-24" onBlur={(e) => { const v = cleanCode(e.target.value, 12); if (v !== c.code) update.mutate({ id: c.id, code: v }); }} />
                <Button size="sm" variant="outline" onClick={() => update.mutate({ id: c.id, active: !c.active })}>{c.active ? "Hide" : "Show"}</Button>
                <Button size="icon" variant="ghost" aria-label={`Remove ${c.name}`} onClick={() => { if (confirm(`Remove category ${c.name}? Old letters keep their category.`)) remove.mutate(c.id); }}><Trash2 className="size-4" /></Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function LetterNumberingAdmin() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["letter-numbering"], retry: false, queryFn: async () => { const { data, error } = await db.from("letter_gard_settings").select("org_prefix,outgoing_code,incoming_code,reference_code").maybeSingle(); if (error) throw fail(error); return (data ?? { org_prefix: "RILOYD", outgoing_code: "OUT", incoming_code: "IN", reference_code: "REF" }) as Numbering; } });
  const [f, setF] = useState<Numbering | null>(null);
  useEffect(() => { if (q.data) setF(q.data); }, [q.data]);
  const save = useMutation({ mutationFn: async (v: Numbering) => { const { error } = await db.from("letter_gard_settings").upsert({ id: true, ...v, updated_at: new Date().toISOString() }); if (error) throw fail(error); }, onSuccess: () => { void qc.invalidateQueries({ queryKey: ["letter-numbering"] }); toast.success("Saved"); }, onError: (e: Error) => toast.error(e.message) });
  if (q.isError) return <p className="text-sm text-muted-foreground">{q.error.message}</p>;
  if (!f) return <p className="text-sm text-muted-foreground">Loading…</p>;
  const year = new Date().getFullYear();
  const field = (k: keyof Numbering, label: string) => <div className="grid gap-1.5"><Label htmlFor={`ln-${k}`}>{label}</Label><Input id={`ln-${k}`} value={f[k]} required onChange={(e) => setF({ ...f, [k]: cleanCode(e.target.value, 20) })} /></div>;
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save.mutate(f); }}>
      <div><h3 className="font-semibold">Number prefixes</h3><p className="text-sm text-muted-foreground">Used when Admin approves a letter. Letters already issued keep their numbers.</p></div>
      <div className="grid gap-3 sm:grid-cols-2">{field("org_prefix", "Company prefix")}{field("outgoing_code", "Outgoing letter code")}{field("incoming_code", "Received letter code")}{field("reference_code", "Reference number code")}</div>
      <div className="rounded-lg border border-border bg-surface p-3 text-sm">
        <p>Outgoing letter (centralized): <b>{f.org_prefix}/{f.outgoing_code}/{year}/000001</b></p>
        <p>Received letter (centralized): <b>{f.org_prefix}/{f.incoming_code}/{year}/000002</b></p>
        <p>Reference (category &amp; subcategory-wise): <b>{f.org_prefix}/{f.reference_code}/HR/OFFER/{year}/000001</b></p>
      </div>
      <Button disabled={save.isPending || !f.org_prefix || !f.outgoing_code || !f.incoming_code || !f.reference_code}>Save prefixes</Button>
    </form>
  );
}

export function LetterDeskSummary({ letters }: { letters: LetterRecord[] }) {
  const count = (fn: (l: LetterRecord) => boolean) => letters.filter(fn).length;
  const cards = [
    ["Waiting for approval", count((l) => l.status === "pending")],
    ["Drafts", count((l) => l.status === "draft")],
    ["Issued", count((l) => l.status === "approved")],
    ["Not yet dispatched", count((l) => l.status === "approved" && l.direction === "outgoing" && !l.dispatched_at)],
    ["Received letters", count((l) => l.direction === "incoming")],
  ] as const;
  return <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-5">{cards.map(([label, n]) => <article key={label} className="rounded-xl border border-border bg-card p-4"><p className="text-xs font-semibold text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-bold tabular-nums">{n}</p></article>)}</div>;
}
