import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Empty, ErrorNote, Field, inputCls, Loading, Pill, Table, Td } from "@/components/work/common";
import { createDealRoomLink } from "@/lib/deal-room/deal-room.functions";
import { dealRoomState } from "@/lib/deal-room/rules";

type Access = { id: string; investor_name: string; investor_firm: string; investor_email: string; token: string; created_at: string; expires_at: string; revoked_at: string | null; nda_signed_at: string | null; nda_signed_name: string; nda_ip: string | null; view_count: number; last_viewed_at: string | null };
type Ev = { access_id: string; action: string; created_at: string };
const when = (d: string | null) => d ? new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
const stateLabel = { revoked: ["Closed", "muted"], expired: ["Expired", "muted"], nda_required: ["NDA pending", "warning"], open: ["NDA signed", "success"] } as const;

/** Ventures desk: private investor links for one application, NDA status and every view. */
export function DealRoomLinks({ applicationId }: { applicationId: string }) {
  const qc = useQueryClient(); const create = useServerFn(createDealRoomLink);
  const [f, setF] = useState({ investorName: "", investorFirm: "", investorEmail: "" });
  const list = useQuery({ queryKey: ["deal-room", applicationId], queryFn: async () => {
    const { data, error } = await supabase.from("deal_room_access").select("id, investor_name, investor_firm, investor_email, token, created_at, expires_at, revoked_at, nda_signed_at, nda_signed_name, nda_ip, view_count, last_viewed_at").eq("application_id", applicationId).order("created_at", { ascending: false });
    if (error) throw error; const rows = (data ?? []) as Access[];
    const { data: ev } = rows.length ? await supabase.from("deal_room_events").select("access_id, action, created_at").in("access_id", rows.map(r => r.id)) : { data: [] };
    return { rows, events: (ev ?? []) as Ev[] };
  } });
  const link = (t: string) => `${window.location.origin}/deal-room/${t}`;
  const add = useMutation({ mutationFn: () => create({ data: { applicationId, ...f } }), onSuccess: r => { void navigator.clipboard?.writeText(link(r.token)).catch(() => undefined); toast.success("Deal room link created and copied."); setF({ investorName: "", investorFirm: "", investorEmail: "" }); void qc.invalidateQueries({ queryKey: ["deal-room", applicationId] }); } });
  const revoke = useMutation({ mutationFn: async (id: string) => { const { error } = await supabase.from("deal_room_access").update({ revoked_at: new Date().toISOString() }).eq("id", id); if (error) throw error; }, onSuccess: () => void qc.invalidateQueries({ queryKey: ["deal-room", applicationId] }) });
  const count = (id: string, action: string) => list.data?.events.filter(e => e.access_id === id && e.action === action).length ?? 0;
  return <div className="mt-5 rounded-md border border-border p-4">
    <p className="text-sm font-semibold">Investor deal room</p>
    <p className="mb-3 text-xs text-muted-foreground">Create a private link for each investor. They must sign the NDA before the pitch deck, video and business details open. Admins and you get an alert when they sign and when they open the deck. Links last 30 days.</p>
    <div className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
      <Field label="Investor name"><input className={inputCls} value={f.investorName} maxLength={120} onChange={e => setF({ ...f, investorName: e.target.value })} /></Field>
      <Field label="Firm / fund (optional)"><input className={inputCls} value={f.investorFirm} maxLength={160} onChange={e => setF({ ...f, investorFirm: e.target.value })} /></Field>
      <Field label="Email (optional)"><input className={inputCls} type="email" value={f.investorEmail} maxLength={200} onChange={e => setF({ ...f, investorEmail: e.target.value })} /></Field>
      <Button disabled={add.isPending || f.investorName.trim().length < 2} onClick={() => add.mutate()}>{add.isPending ? "Creating…" : "Create link"}</Button>
    </div>
    <ErrorNote error={add.error || revoke.error} />
    <div className="mt-3">{list.isPending ? <Loading /> : list.error ? <ErrorNote error={list.error} /> : !list.data.rows.length ? <Empty>No investor links yet.</Empty> :
      <Table exportName="deal-room-links" head={["Investor", "Status", "NDA", "Views", "Deck / video opened", ""]}>
        {list.data.rows.map(a => { const st = dealRoomState(a); const [label, tone] = stateLabel[st]; return <tr key={a.id} className="border-b border-border">
          <Td className="font-medium">{a.investor_name}<div className="text-xs text-muted-foreground">{[a.investor_firm, a.investor_email].filter(Boolean).join(" · ") || "—"}</div></Td>
          <Td><Pill tone={tone}>{label}</Pill><div className="text-xs text-muted-foreground">till {when(a.expires_at)}</div></Td>
          <Td className="text-xs">{a.nda_signed_at ? <>{a.nda_signed_name}<div className="text-muted-foreground">{when(a.nda_signed_at)}{a.nda_ip ? ` · IP ${a.nda_ip}` : ""}</div></> : "—"}</Td>
          <Td className="text-xs">{a.view_count}<div className="text-muted-foreground">last {when(a.last_viewed_at)}</div></Td>
          <Td className="text-xs">Deck {count(a.id, "deck_opened")} · Video {count(a.id, "video_opened")}</Td>
          <Td><span className="flex flex-wrap gap-1">{(st === "open" || st === "nda_required") && <><Button size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(link(a.token)).then(() => toast.success("Link copied."))}>Copy link</Button>
            <Button size="sm" variant="ghost" disabled={revoke.isPending} onClick={() => revoke.mutate(a.id)}>Close link</Button></>}</span></Td>
        </tr>; })}
      </Table>}</div>
  </div>;
}
