import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { listSignatories, safeSignature } from "@/lib/letter-gard/signatories";

const db = supabase as unknown as SupabaseClient;

export function SignatoriesAdmin() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["letter-signatories", "all"], queryFn: () => listSignatories(true), retry: false });
  const [name, setName] = useState(""); const [designation, setDesignation] = useState(""); const [sig, setSig] = useState<string | null>(null);
  const done = () => { void qc.invalidateQueries({ queryKey: ["letter-signatories"] }); toast.success("Saved"); };
  const add = useMutation({
    mutationFn: async () => { const { error } = await db.from("letter_gard_signatories").insert({ name: name.trim(), designation: designation.trim(), signature_data: sig }); if (error) throw error; },
    onSuccess: () => { setName(""); setDesignation(""); setSig(null); done(); }, onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => { const { error } = await db.from("letter_gard_signatories").update({ active: false }).eq("id", id); if (error) throw error; },
    onSuccess: done, onError: (e: Error) => toast.error(e.message),
  });
  const pick = (f: File | undefined) => {
    if (!f) return;
    if (f.size > 300_000) { toast.error("Signature picture must be under 300 KB"); return; }
    const r = new FileReader(); r.onload = () => { const v = safeSignature(String(r.result)); if (!v) toast.error("Use a PNG, JPG or WEBP picture"); setSig(v); }; r.readAsDataURL(f);
  };
  const list = (q.data ?? []).filter((s) => s.active);
  return (
    <div className="space-y-5">
      <div>
        <h3 className="font-semibold">Signing authorities</h3>
        <p className="text-sm text-muted-foreground">Letters are signed by the person who issues them. Add people here to issue a letter on their behalf — choose them while writing the letter.</p>
      </div>
      <form className="grid gap-3 rounded-lg border border-border p-4 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); if (name.trim()) add.mutate(); }}>
        <div className="grid gap-1.5"><Label htmlFor="sg-name">Name</Label><Input id="sg-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required /></div>
        <div className="grid gap-1.5"><Label htmlFor="sg-des">Designation</Label><Input id="sg-des" value={designation} onChange={(e) => setDesignation(e.target.value)} maxLength={120} placeholder="e.g. Director" /></div>
        <div className="grid gap-1.5"><Label htmlFor="sg-img">Signature picture (optional)</Label><Input id="sg-img" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => pick(e.target.files?.[0])} /></div>
        {sig && <img src={sig} alt="Signature preview" className="max-h-14 rounded border border-border bg-background p-1" />}
        <div className="sm:col-span-3"><Button disabled={add.isPending}>Add signing authority</Button></div>
      </form>
      {q.isError ? <p className="text-sm text-muted-foreground">{q.error.message}</p> : list.length === 0 ? <p className="text-sm text-muted-foreground">No signing authorities yet.</p> : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {list.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 p-3">
              <div className="flex items-center gap-3">{s.signature_data && <img src={s.signature_data} alt="" className="h-10 max-w-32 object-contain" />}<div><p className="text-sm font-semibold">{s.name}</p><p className="text-xs text-muted-foreground">{s.designation || "—"}</p></div></div>
              <Button variant="ghost" size="icon" aria-label={`Remove ${s.name}`} onClick={() => { if (confirm(`Remove ${s.name}?`)) remove.mutate(s.id); }}><Trash2 className="size-4" /></Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
