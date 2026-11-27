import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, Search, ShieldX, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Empty, ErrorNote, Field, inputCls, Loading, Panel, Pill, Table, Td } from "@/components/work/common";
import { isSuspect, paymentSourceLabel, paymentStateLabel, type DirectoryRow } from "@/lib/payments/verification";
import { shownTxn } from "@/lib/payments/refs";
import { revenueCards, type RevenueMonitor } from "@/lib/payments/revenue-monitor";

const inr = (n: number) => `₹${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const when = (s: string) => new Date(s).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

/** Admin-only money view: verified vs non-verified, their total, what was paid out, net revenue and the transactions behind it. */
export function RevenueMonitorPanel() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [applied, setApplied] = useState("");
  const [removing, setRemoving] = useState<DirectoryRow | null>(null);
  const isAdmin = useIsAdmin();

  const money = useQuery({ queryKey: ["revenue-monitor"], queryFn: async () => {
    const { data, error } = await supabase.rpc("admin_revenue_monitor");
    if (error) throw error;
    return data as unknown as RevenueMonitor;
  } });
  const txns = useQuery({ queryKey: ["payment-directory", "monitor", applied], queryFn: async () => {
    const { data, error } = await supabase.rpc("payment_directory", { _search: applied, _state: "all", _limit: 400 });
    if (error) throw error;
    return (data ?? []) as DirectoryRow[];
  } });

  const people = useQuery({ queryKey: ["revenue-monitor-people"], enabled: Boolean(money.data?.by_person?.length), queryFn: async () => {
    const ids = (money.data?.by_person ?? []).map(p => p.owner).filter(Boolean) as string[];
    const named = await Promise.all(ids.slice(0, 20).map(async id => {
      const { data } = await supabase.rpc("person_name", { _uid: id } as never);
      return { id, name: typeof data === "string" && data ? data : "Employee" };
    }));
    return Object.fromEntries(named.map(p => [p.id, p.name]));
  } });

  const decide = useMutation({
    mutationFn: async ({ row, approve }: { row: DirectoryRow; approve: boolean }) => {
      const { error } = await supabase.rpc("payment_mark", { _source: row.source, _id: row.record_id, _approve: approve, _note: "" });
      if (error) throw error;
    },
    onSuccess: (_r, v) => { toast.success(v.approve ? "Payment verified." : "Payment rejected."); void qc.invalidateQueries({ queryKey: ["payment-directory"] }); void qc.invalidateQueries({ queryKey: ["revenue-monitor"] }); },
    onError: e => toast.error(e instanceof Error ? e.message : "Could not update the payment."),
  });
  const del = useMutation({
    mutationFn: async ({ row, why }: { row: DirectoryRow; why: string }) => {
      const { error } = await supabase.rpc("payment_delete", { _source: row.source, _id: row.record_id, _note: why });
      if (error) throw error;
    },
    onSuccess: () => { setRemoving(null); toast.success("Transaction deleted."); void qc.invalidateQueries({ queryKey: ["payment-directory"] }); void qc.invalidateQueries({ queryKey: ["revenue-monitor"] }); },
    onError: e => toast.error(e instanceof Error ? e.message : "Could not delete."),
  });

  const rows = (txns.data ?? []).filter(r => Boolean((r.txn_id ?? "").trim() || (r.utr ?? "").trim()));
  const m = money.data;

  return <div className="grid gap-5">
    <ErrorNote error={money.error} />
    {money.isPending ? <Loading /> : m && <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      {revenueCards(m).map(c => <div key={c.key} className={`dash-card p-4 ${c.key === "net" ? "border-[var(--dash-success)]" : ""}`}>
        <p className="text-xs text-muted-foreground">{c.label}</p>
        <p className="mt-1 text-2xl font-bold tabular-nums">{inr(c.value)}</p>
        <p className="mt-1 text-[11px] text-muted-foreground">{c.note}</p>
      </div>)}
    </div>}
    {m && <Panel title="Transactions">
      <ul className="grid gap-1.5 text-sm sm:grid-cols-3">
        <li className="flex justify-between"><span>Verified</span><b>{m.counts?.verified ?? 0}</b></li>
        <li className="flex justify-between"><span>Non-verified</span><b>{m.counts?.unverified ?? 0}</b></li>
        <li className="flex justify-between"><span>Rejected</span><b>{m.counts?.rejected ?? 0}</b></li>
      </ul>
    </Panel>}
    <div className="grid gap-5 lg:grid-cols-2">
      <Panel title="Revenue by source">
        {!m?.by_source?.length ? <Empty>No revenue recorded yet.</Empty> : <Table exportName="revenue-by-source" head={["Source", "Verified", "Non-verified", "Transactions"]}>
          {m.by_source.map(s => <tr key={s.source} className="border-b border-border">
            <Td className="font-semibold">{s.source}</Td><Td className="tabular-nums">{inr(s.verified)}</Td><Td className="tabular-nums">{inr(s.unverified)}</Td><Td className="tabular-nums">{s.transactions}</Td>
          </tr>)}
        </Table>}
      </Panel>
      <Panel title="Revenue by employee">
        {!m?.by_person?.length ? <Empty>No revenue recorded yet.</Empty> : <Table exportName="revenue-by-employee" head={["Employee", "Verified", "Non-verified", "Transactions"]}>
          {m.by_person.map(p => <tr key={p.owner ?? "none"} className="border-b border-border">
            <Td className="font-semibold">{p.owner ? people.data?.[p.owner] ?? "Employee" : "Unassigned"}</Td>
            <Td className="tabular-nums">{inr(p.verified)}</Td><Td className="tabular-nums">{inr(p.unverified)}</Td><Td className="tabular-nums">{p.transactions}</Td>
          </tr>)}
        </Table>}
      </Panel>
    </div>
    <Panel title="All transactions" actions={<form className="flex gap-2" onSubmit={e => { e.preventDefault(); setApplied(search.trim()); }}>
      <input aria-label="Search transaction ID, UTR, reference, name or mobile" className={`${inputCls} w-64`} placeholder="Transaction ID, UTR, reference, name, mobile" value={search} onChange={e => setSearch(e.target.value)} />
      <Button type="submit" size="sm" variant="outline"><Search className="size-4" />Search</Button>
    </form>}>
      <p className="mb-3 text-xs text-muted-foreground">Verified and non-verified money with the transaction behind it. Verifying moves an entry into verified revenue; deleting is logged with your reason.</p>
      <ErrorNote error={txns.error ?? decide.error} />
      {txns.isPending ? <Loading /> : !rows.length ? <Empty>No transactions yet.</Empty> : <Table exportName="revenue-transactions" head={["Transaction ID", "Bank ref / UTR", "Status", "Payer", "Form / programme", "Amount", "Sent", ""]}>
        {rows.map(r => <tr key={`${r.source}-${r.record_id}`} className="border-b border-border">
          <Td className="font-mono text-xs">{shownTxn(r.txn_id, r.utr) || "—"}{isSuspect(r) && <div className="mt-1 text-[11px] text-destructive">On {r.same_txn_count} entries</div>}</Td>
          <Td className="font-mono text-xs">{r.utr || "—"}</Td>
          <Td><Pill tone={r.state === "verified" ? "success" : r.state === "rejected" ? "muted" : "warning"}>{paymentStateLabel[r.state] ?? r.state}</Pill></Td>
          <Td>{r.payer || "—"}{r.phone && <div className="text-xs text-muted-foreground">{r.phone}</div>}</Td>
          <Td className="text-xs">{r.programme}<div className="text-muted-foreground">{paymentSourceLabel[r.source]}</div></Td>
          <Td className="tabular-nums">{inr(r.amount)}</Td>
          <Td className="whitespace-nowrap text-xs">{when(r.submitted_at)}</Td>
          <Td><div className="flex gap-1.5">
            {r.state === "unverified" && <>
              <Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate({ row: r, approve: true })}><BadgeCheck className="size-4" />Verify</Button>
              <Button size="sm" variant="outline" disabled={decide.isPending} onClick={() => decide.mutate({ row: r, approve: false })}><ShieldX className="size-4" />Reject</Button>
            </>}
            {isAdmin && <Button size="sm" variant="ghost" className="text-destructive" disabled={del.isPending} aria-label={`Delete transaction ${r.txn_id}`} onClick={() => setRemoving(r)}><Trash2 className="size-4" />Delete</Button>}
          </div></Td>
        </tr>)}
      </Table>}
    </Panel>
    {removing && <DeleteDialog row={removing} busy={del.isPending} error={del.error} onClose={() => { setRemoving(null); del.reset(); }} onDelete={why => del.mutate({ row: removing, why })} />}
  </div>;
}

function DeleteDialog({ row, busy, error, onClose, onDelete }: { row: DirectoryRow; busy: boolean; error: unknown; onClose: () => void; onDelete: (why: string) => void }) {
  const [why, setWhy] = useState("");
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent>
      <DialogHeader><DialogTitle>Delete transaction</DialogTitle></DialogHeader>
      <div className="grid gap-3 text-sm">
        <p><span className="font-mono">{shownTxn(row.txn_id, row.utr) || row.utr}</span> · {inr(row.amount)} · {row.payer || "—"} · {row.programme}</p>
        {row.state === "verified" && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-2 text-destructive">This payment is <b>verified</b>. Deleting it also removes the revenue it added for the employee and the company totals.</p>}
        <p className="text-muted-foreground">This cannot be undone. The delete is saved in the activity log with your reason.</p>
        <Field label="Reason (optional)"><textarea className="h-20 w-full rounded-md border border-border bg-background p-2 text-sm" value={why} onChange={e => setWhy(e.target.value)} maxLength={300} /></Field>
        <ErrorNote error={error} />
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="destructive" disabled={busy} onClick={() => onDelete(why)}><Trash2 className="size-4" />{busy ? "Deleting…" : "Delete"}</Button></div>
      </div>
    </DialogContent>
  </Dialog>;
}

function useIsAdmin(): boolean {
  const q = useQuery({ queryKey: ["is-admin"], staleTime: 300_000, queryFn: async () => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return false;
    const { data } = await supabase.rpc("has_role", { _user_id: u.user.id, _role: "admin" });
    return Boolean(data);
  } });
  return Boolean(q.data);
}
