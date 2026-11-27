import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Download, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { letterRpc } from "@/lib/letter-gard/api";
import { supabase } from "@/integrations/supabase/client";
import { deliveryModes, logisticsSchema, type LogisticsRecord, type DeliverySlip } from "@/lib/letter-gard/logistics";
import { deliveryLabels, slipDocument } from "@/lib/letter-gard/slip";
import type { LetterRecord } from "@/lib/letter-gard/rules";
export function DeliveryFields({ incoming, person = "", handler = "" }: { incoming: boolean; person?: string; handler?: string }) {
  const [mode, setMode] = useState("hand");
  const keys = ["occurred_at", "person", "organisation", "address", "email", "phone", "handler", "location", ...(mode === "post" || mode === "courier" ? ["carrier", "tracking"] : []), ...(mode === "email" ? ["sender_email", "message_id"] : []), "documents", "condition", "proof", "notes"];
  return <fieldset className="space-y-4 border-t border-border pt-4"><legend className="font-semibold">{incoming ? "Receiving details" : "Dispatch / delivery details"}</legend><div className="grid gap-4 sm:grid-cols-2">
    <div className="grid gap-1.5"><Label htmlFor="delivery-mode">Mode</Label><select id="delivery-mode" name="delivery_mode" value={mode} onChange={e => setMode(e.target.value)} className="h-9 rounded-md border border-input bg-background px-3 text-sm">{deliveryModes.map(m => <option key={m} value={m}>{m}</option>)}</select></div>
    <div className="grid gap-1.5"><Label htmlFor="delivery-status">Status</Label><select id="delivery-status" name="delivery_status" className="h-9 rounded-md border border-input bg-background px-3 text-sm">{(incoming ? ["received"] : ["sent", "delivered", "returned"]).map(s => <option key={s}>{s}</option>)}</select></div>
    {keys.map(k => <div key={k} className="grid min-w-0 gap-1.5"><Label htmlFor={`delivery-${k}`}>{deliveryLabels[k as keyof typeof deliveryLabels]}</Label><Input id={`delivery-${k}`} name={`delivery_${k}`} type={k === "occurred_at" ? "datetime-local" : k.includes("email") ? "email" : "text"} defaultValue={k === "person" ? person : k === "handler" ? handler : ""} required={["occurred_at", "person", "handler", "location", "documents", "carrier", "tracking", "sender_email", "message_id"].includes(k) || (mode === "email" && k === "email") || (mode === "whatsapp" && k === "phone")} maxLength={k === "documents" || k === "notes" || k === "proof" ? 2000 : k === "address" ? 1000 : 250} /></div>)}
  </div></fieldset>;
}
export function deliveryFormData(f: FormData) {
  const values = Object.fromEntries(Array.from(f.entries()).filter(([k]) => k.startsWith("delivery_")).map(([k,v]) => [k.slice(9), String(v)]));
  const parsed = logisticsSchema.parse(values);
  return { ...parsed, occurred_at: new Date(parsed.occurred_at).toISOString() };
}
export function DeliveryRecords({ letter, handler }: { letter: LetterRecord; handler: string }) {
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false), [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ["letter-delivery", letter.id], queryFn: async () => { const { data, error } = await supabase.from("letter_gard_logistics").select("*").eq("letter_id", letter.id).order("created_at", { ascending: false }).limit(100); if (error) throw error; return data as unknown as LogisticsRecord[]; } });
  return <section className="space-y-4"><h3 className="font-semibold">Receiving & dispatch records</h3>
    {q.isError && <p role="alert" className="text-sm text-destructive">Records unavailable</p>}
    {q.data?.map(r => <article key={r.id} className="space-y-2 border-b border-border py-3"><p className="break-all text-sm font-semibold">{r.receipt_number}</p><dl className="grid gap-2 text-xs sm:grid-cols-2">{Object.entries(r.data).filter(([,v]) => Boolean(v)).map(([k,v]) => <div key={k}><dt className="text-muted-foreground">{deliveryLabels[k as keyof typeof deliveryLabels]}</dt><dd className="break-words">{String(v)}</dd></div>)}<div><dt className="text-muted-foreground">Recorded by</dt><dd>{r.actor_name} · {new Date(r.created_at).toLocaleString("en-IN")}</dd></div></dl>
      <SlipDownload slip={{ ...r, receipt_number: r.receipt_number || "", title: letter.title, party: letter.party, external_reference: letter.external_reference, letter_number: letter.letter_number, reference_number: letter.reference_number }} />
      {r.receipt_token && <Button variant="outline" size="sm" onClick={() => void navigator.clipboard.writeText(`${window.location.origin}/delivery-slip?token=${r.receipt_token}`).then(() => toast.success("Recipient link copied")).catch(() => toast.error("Could not copy link"))}><Copy className="size-4" />Copy recipient link</Button>}
    </article>)}
    {letter.status !== "revoked" && (letter.direction === "incoming" || letter.status === "approved") && <Button variant="outline" onClick={() => setAdding(!adding)}><Plus className="size-4" />{letter.direction === "incoming" ? "Record receiving" : "Record dispatch / delivery"}</Button>}
    {adding && <form className="space-y-4" onSubmit={async e => { e.preventDefault(); setBusy(true); try { await letterRpc("letter_gard_record_delivery", { _id: letter.id, _data: deliveryFormData(new FormData(e.currentTarget)) }); await qc.invalidateQueries({ queryKey: ["letter-delivery", letter.id] }); void qc.invalidateQueries({ queryKey: ["letter-gard"] }); void qc.invalidateQueries({ queryKey: ["letter-gard-events", letter.id] }); setAdding(false); toast.success("Record saved"); } catch (err) { toast.error(err instanceof Error ? err.message : "Could not save"); } finally { setBusy(false); } }}><DeliveryFields incoming={letter.direction === "incoming"} person={letter.party} handler={handler} /><Button disabled={busy}>Save record & generate slip</Button></form>}
  </section>;
}
export function SlipDownload({ slip }: { slip: DeliverySlip }) {
  const [busy, setBusy] = useState(false), [blob, setBlob] = useState<Blob | null>(null);
  return <Button type="button" variant="outline" size="sm" disabled={busy} onClick={async () => { try { if (blob) { const { downloadLetterBlob } = await import("@/lib/letter-gard/pdf-browser"); downloadLetterBlob(blob, slip.receipt_number); return; } setBusy(true); const { letterPdf } = await import("@/lib/letter-gard/pdf-browser"); setBlob(await letterPdf(await slipDocument(slip))); } catch { toast.error("Slip PDF could not be prepared"); } finally { setBusy(false); } }}><Download className="size-4" />{busy ? "Preparing…" : blob ? "Download slip PDF" : "Prepare slip PDF"}</Button>;
}