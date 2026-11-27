import { useQuery } from "@tanstack/react-query";
import { MessageCircle, Phone } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Empty, ErrorNote, Loading, Panel, Pill, Table, Td } from "@/components/work/common";
import { nurtureMessage, nurtureSteps, waDirectUrl } from "@/lib/crm/nurture";

/** People who got a reference number but did not pay: WhatsApp reminders at 1 hour and next morning, call task on day 3. */
export function PaymentDropoffs() {
  const q = useQuery({ queryKey: ["crm-payment-dropoffs"], queryFn: async () => { const { data, error } = await supabase.rpc("crm_payment_dropoffs"); if (error) throw error; return data ?? []; } });
  if (q.isPending) return <Loading />;
  if (q.error) return <ErrorNote error={q.error} />;
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const rows = q.data;
  return <Panel title={`Payment drop-offs (${rows.length})`}>
    <p className="mb-3 text-xs text-muted-foreground">Registered but not paid. Follow-up plan: {nurtureSteps.map(s => `${s.label} (${s.when})`).join(" → ")}. Day-3 call tasks appear in your Tasks list automatically. The WhatsApp buttons open a ready message from your phone or WhatsApp Web.</p>
    {!rows.length ? <Empty>No pending payments right now.</Empty> :
      <Table exportName="payment-dropoffs" head={["Person", "Programme", "Reference", "Registered", "Owner", "Next step", ""]}>
        {rows.map(r => {
          const link = `${origin}${r.page || "/"}`;
          const hours = (Date.now() - new Date(r.registered_at).getTime()) / 36e5;
          const step = r.task_created || hours >= 48 ? "call" : r.morning_due ? "morning" : "reminder_1h";
          const wa = step === "call" ? "" : waDirectUrl(r.phone, nurtureMessage(step, { name: r.name, programme: r.programme, ref: r.ref_code, link }));
          return <tr key={`${r.source}-${r.source_id}`} className="border-b border-border">
            <Td className="font-medium">{r.name || "—"}<div className="text-xs text-muted-foreground">{r.phone}</div></Td>
            <Td className="text-xs">{r.programme}</Td>
            <Td className="text-xs">{r.ref_code}</Td>
            <Td className="text-xs">{new Date(r.registered_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</Td>
            <Td className="text-xs">{r.owner_name || "Unassigned"}</Td>
            <Td>{step === "call" ? <Pill tone="danger">Urgent: call</Pill> : step === "morning" ? <Pill tone="warning">Morning reminder</Pill> : <Pill>1-hour reminder</Pill>}</Td>
            <Td><div className="flex gap-2">
              {wa && <Button size="sm" variant="outline" asChild><a href={wa} target="_blank" rel="noreferrer noopener"><MessageCircle className="size-4" />WhatsApp</a></Button>}
              {r.phone && <Button size="sm" variant="outline" asChild><a href={`tel:${r.phone.replace(/[^\d+]/g, "")}`}><Phone className="size-4" />Call</a></Button>}
            </div></Td>
          </tr>;
        })}
      </Table>}
  </Panel>;
}
