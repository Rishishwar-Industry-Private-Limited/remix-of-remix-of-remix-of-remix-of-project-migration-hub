import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Copy, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Empty, ErrorNote, inputCls, Loading, Panel, Pill } from "@/components/work/common";
import { whatsappShareUrl } from "@/lib/share/whatsapp";
import { digestText, totalForms, totalReceived, totalVerified, type Digest, type DigestPerson } from "@/lib/admin/digest";

const inr = (n: number) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;
const todayIST = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

/** Admin / Director evening summary: the whole company's day without opening every dashboard. */
export function DailyDigest() {
  const [day, setDay] = useState(todayIST());
  const q = useQuery({ queryKey: ["admin-daily-digest", day], queryFn: async () => {
    const { data, error } = await supabase.rpc("admin_daily_digest", { _day: day });
    if (error) throw error; return data as unknown as Digest;
  } });
  const d = q.data;
  const text = d ? digestText(d) : "";
  const people = (l: DigestPerson[], empty: string, money = true) => l.length ? <ul className="grid gap-1 text-sm">{l.map((p, i) => <li key={`${p.name}-${i}`} className="flex justify-between gap-3"><span>{p.name} <span className="text-xs text-muted-foreground">{p.role}</span></span>{money && p.amount != null && <span className="text-muted-foreground">{inr(p.amount)}{p.target ? ` / ${inr(p.target)}` : ""}</span>}</li>)}</ul> : <Empty>{empty}</Empty>;
  return <div className="grid gap-5">
    <Panel title="Evening summary" actions={<>
      <input type="date" aria-label="Day" className={`${inputCls} w-40`} value={day} max={todayIST()} onChange={e => setDay(e.target.value || todayIST())} />
      <Button size="sm" variant="outline" disabled={!d} onClick={() => { void navigator.clipboard.writeText(text); toast.success("Summary copied."); }}><Copy className="size-4" />Copy</Button>
      <Button size="sm" asChild disabled={!d}><a href={d ? whatsappShareUrl(text) : undefined} target="_blank" rel="noreferrer"><MessageCircle className="size-4" />Share on WhatsApp</a></Button>
    </>}>
      <p className="text-sm text-muted-foreground">Everything for the chosen day (India time). The automatic 8 PM WhatsApp / email copy starts once a sending service is connected; until then share it with one tap.</p>
    </Panel>
    <ErrorNote error={q.error} />
    {q.isPending ? <Loading /> : d && <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[["New forms", String(totalForms(d))], ["Money received", inr(totalReceived(d))], ["Verified today", inr(totalVerified(d))], ["Payments waiting for check", String(d.money.waiting_check)]].map(([l, v]) => <div key={l} className="dash-card p-4"><p className="text-xs text-muted-foreground">{l}</p><p className="mt-1 text-2xl font-bold">{v}</p></div>)}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Forms by category"><ul className="grid gap-1.5 text-sm">{Object.entries(d.forms).sort((a, b) => Number(b[1]) - Number(a[1])).map(([k, n]) => <li key={k} className="flex justify-between"><span>{k}</span><b>{n}</b></li>)}</ul></Panel>
        <Panel title="Collections">
          <ul className="grid gap-1.5 text-sm">
            <li className="flex justify-between"><span>Sales collections recorded</span><b>{inr(d.money.sales_recorded)}</b></li>
            <li className="flex justify-between"><span>Sales collections verified</span><b>{inr(d.money.sales_verified)}</b></li>
            <li className="flex justify-between"><span>Programme fees received</span><b>{inr(d.money.programme_received)}</b></li>
            <li className="flex justify-between"><span>Programme fees verified</span><b>{inr(d.money.programme_verified)}</b></li>
            <li className="flex justify-between"><span>Education Support fees received</span><b>{inr(d.money.education_received)}</b></li>
            <li className="flex justify-between"><span>Education Support fees verified</span><b>{inr(d.money.education_verified)}</b></li>
          </ul>
        </Panel>
        <Panel title={<>Target achieved this month <Pill tone="success">{d.sales.achieved.length}</Pill></>}>{people(d.sales.achieved, "Nobody has reached the monthly target yet.")}</Panel>
        <Panel title={<>Zero broken today <Pill tone="info">{d.sales.zero_broken.length}</Pill></>}>{people(d.sales.zero_broken, "No first sale today.")}</Panel>
        <Panel title={<>Still at zero this month <Pill tone="warning">{d.sales.still_zero.length} of {d.sales.team_size}</Pill></>}>{people(d.sales.still_zero, "Everyone has made a sale this month.", false)}</Panel>
        <Panel title="HR and Finance">
          <ul className="grid gap-1.5 text-sm">
            <li className="flex justify-between"><span>Absent</span><b>{d.hr.absent}</b></li>
            <li className="flex justify-between"><span>On leave</span><b>{d.hr.on_leave}</b></li>
            <li className="flex justify-between"><span>Present / WFH / half day</span><b>{d.hr.present}</b></li>
            <li className="flex justify-between"><span>Attendance not marked</span><b>{d.hr.not_marked}</b></li>
            <li className="flex justify-between"><span>Volunteer payouts pending</span><b>{d.finance.volunteer_payouts} · {inr(d.finance.volunteer_payouts_amount)}</b></li>
            <li className="flex justify-between"><span>Referral payouts pending</span><b>{d.finance.referral_payouts} · {inr(d.finance.referral_payouts_amount)}</b></li>
          </ul>
        </Panel>
      </div>
    </>}
  </div>;
}
