import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, BadgeCheck, FileUp, RefreshCw, Search, ShieldX, Trash2, Upload } from "lucide-react";
import { shownTxn } from "@/lib/payments/refs";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NewRecordTag, NewRecordsBar, useNewRecords } from "@/components/dashboard/new-records";
import { areaCls, Empty, ErrorNote, Field, inputCls, Loading, Panel, Pill, Table, Td } from "@/components/work/common";
import {
  buildBulkRows, chunk, duplicateTxns, guessColumns, isSuspect, parseGatewayCsv, parsePastedTxns, paymentSourceLabel, paymentStateLabel,
  type BulkRow, type DirectoryRow, type GatewayColumns,
} from "@/lib/payments/verification";

const inr = (n: number) => `₹${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const when = (s: string) => new Date(s).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
type Tab = "unverified" | "suspect" | "verified" | "rejected" | "all";
const tabs: [Tab, string][] = [["unverified", "Unverified"], ["suspect", "Suspect"], ["verified", "Verified"], ["rejected", "Rejected"], ["all", "All"]];

/** Verified / Suspect marks used wherever a transaction ID is shown. */
export function PaymentStateBadge({ row }: { row: Pick<DirectoryRow, "state" | "same_txn_count" | "verified_by_bulk"> }) {
  if (row.state === "verified") return <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--dash-success)]"><BadgeCheck className="size-4" aria-hidden />Verified{row.verified_by_bulk ? " · gateway" : ""}</span>;
  if (isSuspect(row)) return <span className="inline-flex items-center gap-1 text-xs font-semibold text-destructive"><AlertTriangle className="size-4" aria-hidden />Suspect</span>;
  if (row.state === "rejected") return <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground"><ShieldX className="size-4" aria-hidden />Rejected</span>;
  return <Pill tone="warning">{paymentStateLabel.unverified}</Pill>;
}

/**
 * One list of every transaction ID sent on any form or recorded as a sales collection.
 * Admin, Accounts and Support verify one by one; Admin and Accounts (`canBulk`) can also upload the payment gateway file.
 */
export function PaymentVerification({ canBulk }: { canBulk: boolean }) {
  const [tab, setTab] = useState<Tab>("unverified");
  const [search, setSearch] = useState(""); const [applied, setApplied] = useState("");
  const [decide, setDecide] = useState<{ row: DirectoryRow; approve: boolean } | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [removing, setRemoving] = useState<DirectoryRow | null>(null);
  const qc = useQueryClient();
  const isAdmin = useIsAdmin();
  // "New" tag on payments sent since you last looked; it goes when you open Verify / Reject or press "Mark all as seen".
  const payNew = useNewRecords("payments");
  const query = useQuery({
    queryKey: ["payment-directory", applied],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("payment_directory", { _search: applied, _state: "all", _limit: 1000 });
      if (error) throw error;
      return (data ?? []) as DirectoryRow[];
    },
  });
  // Forms whose payment is still pending (no transaction ID or UTR yet) are unpaid, so they are not transactions.
  const rows = (query.data ?? []).filter(r => Boolean((r.txn_id ?? "").trim() || (r.utr ?? "").trim()));
  const counts = useMemo(() => ({
    unverified: rows.filter(r => r.state === "unverified").length, suspect: rows.filter(isSuspect).length,
    verified: rows.filter(r => r.state === "verified").length, rejected: rows.filter(r => r.state === "rejected").length, all: rows.length,
  }), [rows]);
  const shown = rows.filter(r => tab === "all" ? true : tab === "suspect" ? isSuspect(r) : r.state === tab);
  const keyOf = (r: DirectoryRow) => `${r.source}:${r.record_id}`;
  // Many at once: only plain unverified entries (Suspect ones always need a note, one by one).
  const pickable = shown.filter(r => r.state === "unverified" && !isSuspect(r));
  const chosen = pickable.filter(r => picked.includes(keyOf(r)));
  const many = useMutation({
    mutationFn: async (approve: boolean) => {
      let done = 0; const failed: string[] = [];
      for (const r of chosen) {
        const { error } = await supabase.rpc("payment_mark", { _source: r.source, _id: r.record_id, _approve: approve, _note: "" });
        if (error) failed.push(`${r.txn_id}: ${error.message}`); else done++;
      }
      return { done, failed, approve };
    },
    onSuccess: r => { setPicked([]); void qc.invalidateQueries({ queryKey: ["payment-directory"] }); if (r.failed.length) toast.error(`${r.done} done, ${r.failed.length} not changed. ${r.failed[0]}`); else toast.success(`${r.done} payment(s) ${r.approve ? "verified" : "rejected"}.`); },
  });

  const del = useMutation({
    mutationFn: async ({ r, why }: { r: DirectoryRow; why: string }) => {
      const { error } = await supabase.rpc("payment_delete", { _source: r.source, _id: r.record_id, _note: why });
      if (error) throw error;
    },
    onSuccess: () => { setRemoving(null); toast.success("Transaction deleted."); void qc.invalidateQueries({ queryKey: ["payment-directory"] }); },
    onError: e => toast.error(e instanceof Error ? e.message : "Could not delete."),
  });
  return <div className="grid gap-5">
    {canBulk && <BulkUpload onDone={() => void qc.invalidateQueries({ queryKey: ["payment-directory"] })} />}
    <Panel title="All transactions" actions={<form className="flex gap-2" onSubmit={e => { e.preventDefault(); setApplied(search.trim()); }}>
      <input aria-label="Search transaction ID, UTR, reference, name or mobile" className={`${inputCls} w-64`} placeholder="Transaction ID, UTR, reference, name, mobile" value={search} onChange={e => setSearch(e.target.value)} />
      <Button type="submit" size="sm" variant="outline"><Search className="size-4" />Search</Button>
    </form>}>
      <p className="mb-3 text-xs text-muted-foreground">Verifying here marks the payment verified on its form, in Programme payments, Education Support and Sales collections. <b>Suspect</b> = the same transaction ID is on more than one entry; it is never verified automatically and only Administrator or Accounts can verify it, with a note.</p>
      <div role="tablist" className="mb-4 flex flex-wrap gap-2">
        {tabs.map(([k, l]) => <Button key={k} role="tab" aria-selected={tab === k} size="sm" variant={tab === k ? "default" : "outline"} onClick={() => setTab(k)}>{l} <span className="ml-1 opacity-70">{counts[k]}</span></Button>)}
      </div>
      <ErrorNote error={query.error ?? many.error} />
      {pickable.length > 0 && <div className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/40 p-2 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" aria-label="Select all unverified" checked={chosen.length === pickable.length} onChange={e => setPicked(e.target.checked ? pickable.map(keyOf) : [])} />Select all ({pickable.length})</label>
        <Button size="sm" disabled={!chosen.length || many.isPending} onClick={() => many.mutate(true)}><BadgeCheck className="size-4" />{many.isPending ? "Saving…" : `Verify selected (${chosen.length})`}</Button>
        {isAdmin && <Button size="sm" variant="outline" disabled={!chosen.length || many.isPending} onClick={() => { if (window.confirm(`Reject ${chosen.length} payment(s)?`)) many.mutate(false); }}>Reject selected</Button>}
      </div>}
      <NewRecordsBar what="payments" count={payNew.count(shown.map(r => ({ id: keyOf(r), createdAt: r.submitted_at })))} onSeeAll={payNew.seeAll} />
      {query.isPending ? <Loading /> : !shown.length ? <Empty>No transaction IDs here.</Empty> :
        <Table exportName="payment-verification" head={["", "Transaction ID", "Bank ref / UTR", "Status", "Reference", "Payer", "Form / programme", "Amount", "Sent", ""]}>
          {shown.map(r => <tr key={`${r.source}-${r.record_id}`} className={`border-b border-border ${isSuspect(r) && r.state === "unverified" ? "bg-destructive/5" : payNew.isNew(keyOf(r), r.submitted_at) ? "dash-new-row" : ""}`}>
            <Td>{r.state === "unverified" && !isSuspect(r) && <input type="checkbox" aria-label={`Select ${r.txn_id}`} checked={picked.includes(keyOf(r))} onChange={e => setPicked(e.target.checked ? [...picked, keyOf(r)] : picked.filter(x => x !== keyOf(r)))} />}</Td>
            <Td className="font-mono text-xs">{payNew.isNew(keyOf(r), r.submitted_at) && <NewRecordTag className="mr-1.5" />}{shownTxn(r.txn_id, r.utr) || "—"}{r.in_gateway && r.state !== "verified" && <div className="mt-1 text-[11px] text-muted-foreground">In a gateway file</div>}{isSuspect(r) && <div className="mt-1 text-[11px] text-destructive">On {r.same_txn_count} entries</div>}</Td>
            <Td className="font-mono text-xs">{r.utr || "—"}</Td>
            <Td><PaymentStateBadge row={r} /></Td>
            <Td className="text-xs">{r.ref_code || "—"}</Td>
            <Td>{r.payer || "—"}{r.phone && <div className="text-xs text-muted-foreground">{r.phone}</div>}</Td>
            <Td className="text-xs">{r.programme}<div className="text-muted-foreground">{paymentSourceLabel[r.source]}</div></Td>
            <Td>{inr(r.amount)}</Td>
            <Td className="whitespace-nowrap text-xs">{when(r.submitted_at)}</Td>
            <Td><div className="flex gap-1.5">{r.state === "unverified" && <>
              <Button size="sm" onClick={() => { payNew.open(keyOf(r)); setDecide({ row: r, approve: true }); }}><BadgeCheck className="size-4" />Verify</Button>
              <Button size="sm" variant="outline" onClick={() => { payNew.open(keyOf(r)); setDecide({ row: r, approve: false }); }}>Reject</Button>
            </>}{isAdmin && <Button size="sm" variant="ghost" className="text-destructive" disabled={del.isPending} aria-label={`Delete transaction ${r.txn_id}`} onClick={() => setRemoving(r)}><Trash2 className="size-4" />Delete</Button>}</div></Td>
          </tr>)}
        </Table>}
    </Panel>
    {removing && <DeleteDialog row={removing} busy={del.isPending} error={del.error} onClose={() => { setRemoving(null); del.reset(); }} onDelete={why => del.mutate({ r: removing, why })} />}
    {decide && <DecideDialog key={`${decide.row.record_id}-${decide.approve}`} row={decide.row} approve={decide.approve} isAdmin={isAdmin} onClose={() => setDecide(null)} onDone={() => { setDecide(null); void qc.invalidateQueries({ queryKey: ["payment-directory"] }); }} />}
  </div>;
}

/** Admin only: delete any transaction, verified ones included (the revenue entry a verified form payment created goes too). */
function DeleteDialog({ row, busy, error, onClose, onDelete }: { row: DirectoryRow; busy: boolean; error: unknown; onClose: () => void; onDelete: (why: string) => void }) {
  const [why, setWhy] = useState("");
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent>
      <DialogHeader><DialogTitle>Delete transaction</DialogTitle></DialogHeader>
      <div className="grid gap-3 text-sm">
        <p><span className="font-mono">{shownTxn(row.txn_id, row.utr) || row.utr}</span>{row.utr && shownTxn(row.txn_id, row.utr) ? <> · UTR <span className="font-mono">{row.utr}</span></> : null} · {inr(row.amount)} · {row.payer || "—"} · {row.programme}</p>
        {row.state === "verified" && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-2 text-destructive">This payment is <b>verified</b>. Deleting it also removes the revenue it added for the employee and the company totals.</p>}
        {row.source === "education" && <p className="text-muted-foreground">The Education Support form stays; only its payment ID / UTR is cleared and the payment goes back to “not paid”.</p>}
        <p className="text-muted-foreground">This cannot be undone. The delete is saved in the activity log with your reason.</p>
        <Field label="Reason (optional)"><textarea className={areaCls} value={why} onChange={e => setWhy(e.target.value)} maxLength={300} /></Field>
        <ErrorNote error={error} />
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="destructive" disabled={busy} onClick={() => onDelete(why)}><Trash2 className="size-4" />{busy ? "Deleting…" : "Delete"}</Button></div>
      </div>
    </DialogContent>
  </Dialog>;
}

/** True when the signed-in person is an Admin (Admin rejects without a reason and may verify own entries). */
function useIsAdmin(): boolean {
  const q = useQuery({ queryKey: ["is-admin"], staleTime: 300_000, queryFn: async () => {
    const { data: u } = await supabase.auth.getUser(); if (!u.user) return false;
    const { data } = await supabase.rpc("has_role", { _user_id: u.user.id, _role: "admin" }); return Boolean(data);
  } });
  return q.data === true;
}

function DecideDialog({ row, approve, isAdmin, onClose, onDone }: { row: DirectoryRow; approve: boolean; isAdmin: boolean; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState("");
  const needNote = approve ? isSuspect(row) : !isAdmin;
  const showNote = needNote || !approve;
  const m = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("payment_mark", { _source: row.source, _id: row.record_id, _approve: approve, _note: note });
      if (error) throw error;
      return data;
    },
    onSuccess: () => { toast.success(approve ? "Payment verified everywhere." : "Payment rejected."); onDone(); },
  });
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent>
      <DialogHeader><DialogTitle>{approve ? "Verify payment" : "Reject payment"}</DialogTitle></DialogHeader>
      <div className="grid gap-3 text-sm">
        <p><span className="font-mono">{shownTxn(row.txn_id, row.utr) || row.utr}</span>{row.utr && shownTxn(row.txn_id, row.utr) ? <> · UTR <span className="font-mono">{row.utr}</span></> : null} · {inr(row.amount)} · {row.payer || "—"} · {row.programme}</p>
        {isSuspect(row) && approve && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-2 text-destructive">This transaction ID is on {row.same_txn_count} entries. Check the gateway or bank statement and write why this entry is the genuine one.</p>}
        {approve && !isSuspect(row) && <p className="text-muted-foreground">Check that this transaction ID and amount appear in your payment gateway or bank statement.</p>}
        {showNote && <Field label={approve ? "Note (required)" : needNote ? "Reason (required)" : "Reason (optional)"}><textarea className={areaCls} value={note} onChange={e => setNote(e.target.value)} maxLength={300} /></Field>}
        <ErrorNote error={m.error} />
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={m.isPending || (needNote && !note.trim())} onClick={() => m.mutate()}>{m.isPending ? "Saving…" : approve ? "Verify" : "Reject"}</Button></div>
      </div>
    </DialogContent>
  </Dialog>;
}

async function readSheet(file: File): Promise<{ headers: string[]; rows: string[][] }> {
  if (/\.xlsx$/i.test(file.name)) {
    const ExcelJS = await import("exceljs");
    const book = new ExcelJS.Workbook(); await book.xlsx.load(await file.arrayBuffer());
    const sheet = book.worksheets[0]; if (!sheet) return { headers: [], rows: [] };
    const all: string[][] = [];
    sheet.eachRow(r => { const vals = (r.values as unknown[]).slice(1).map(v => v == null ? "" : typeof v === "object" && v && "text" in v ? String((v as { text: unknown }).text) : v instanceof Date ? v.toISOString().slice(0, 10) : String(v)); all.push(vals.map(s => s.trim())); });
    const [headers = [], ...rows] = all.filter(r => r.some(Boolean));
    return { headers, rows };
  }
  return parseGatewayCsv(await file.text());
}

type ImportResult = { total: number; matched: number; already_verified: number; unmatched: number; suspect: number; import_id: string };
type GatewayRow = { txn_id: string; amount: number | null; payer: string; result: string; reason: string };

function BulkUpload({ onDone }: { onDone: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [sheet, setSheet] = useState<{ name: string; headers: string[]; rows: string[][] } | null>(null);
  const [cols, setCols] = useState<GatewayColumns | null>(null);
  const [result, setResult] = useState<{ totals: Omit<ImportResult, "import_id">; problems: GatewayRow[] } | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const qc = useQueryClient();
  const imports = useQuery({ queryKey: ["payment-imports"], queryFn: async () => {
    const { data, error } = await supabase.from("payment_gateway_imports").select("id, file_name, total_rows, matched, already_verified, unmatched, suspect, created_at").order("created_at", { ascending: false }).limit(10);
    if (error) throw error; return data ?? [];
  } });
  const [pasted, setPasted] = useState("");
  const prepared = sheet && cols ? buildBulkRows(sheet.rows, cols) : null;
  const dupes = prepared ? duplicateTxns(prepared.rows) : new Set<string>();
  const typed = parsePastedTxns(pasted); const typedDupes = duplicateTxns(typed.rows);

  async function pick(file: File | undefined) {
    setErr(null); setResult(null); if (!file) return;
    try {
      const s = await readSheet(file);
      if (!s.headers.length) throw new Error("This file has no rows.");
      setSheet({ name: file.name, ...s }); setCols(guessColumns(s.headers));
    } catch (e) { setErr(e); setSheet(null); }
  }
  const upload = useMutation({
    mutationFn: async (input?: { name: string; rows: BulkRow[] }) => {
      const job = input ?? (prepared && sheet ? { name: sheet.name, rows: prepared.rows } : null);
      if (!job?.rows.length) throw new Error("No transaction IDs to match. Choose the transaction ID column.");
      const totals = { total: 0, matched: 0, already_verified: 0, unmatched: 0, suspect: 0 }; const ids: string[] = [];
      for (const part of chunk(job.rows)) {
        const { data, error } = await supabase.rpc("payment_bulk_verify", { _file_name: job.name, _rows: part });
        if (error) throw error;
        const r = data as unknown as ImportResult; ids.push(r.import_id);
        for (const k of Object.keys(totals) as (keyof typeof totals)[]) totals[k] += Number(r[k]) || 0;
      }
      const { data: probs } = await supabase.from("payment_gateway_rows").select("txn_id, amount, payer, result, reason").in("import_id", ids).in("result", ["suspect", "unmatched"]).order("result").limit(500);
      return { totals, problems: (probs ?? []) as GatewayRow[] };
    },
    onSuccess: (r, input) => { setResult(r); if (input) setPasted(""); toast.success(`${r.totals.matched} payment(s) verified${input ? "" : " from the gateway file"}.`); void qc.invalidateQueries({ queryKey: ["payment-imports"] }); onDone(); },
  });
  const rematch = useMutation({
    mutationFn: async () => { const { data, error } = await supabase.rpc("payment_rematch"); if (error) throw error; return data as { matched: number; suspect: number }; },
    onSuccess: r => { toast.success(`${r.matched} more payment(s) verified, ${r.suspect} suspect.`); void qc.invalidateQueries({ queryKey: ["payment-imports"] }); onDone(); },
  });
  const colSelect = (k: keyof GatewayColumns, label: string) => sheet && cols && <Field label={label}><select className={inputCls} value={cols[k]} onChange={e => setCols({ ...cols, [k]: Number(e.target.value) })}><option value={-1}>— none —</option>{sheet.headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}</select></Field>;

  return <Panel title="Bulk verify — Excel / CSV file or bulk entry" actions={<Button size="sm" variant="outline" disabled={rematch.isPending} onClick={() => rematch.mutate()} title="Check earlier gateway files again for transaction IDs sent after the upload"><RefreshCw className="size-4" />{rematch.isPending ? "Matching…" : "Match again"}</Button>}>
    <p className="mb-3 text-sm text-muted-foreground">Download all transactions from your payment gateway (Razorpay, PayU, Cashfree, Instamojo…) or bank as CSV or Excel and upload it here. Every transaction ID or UTR that matches exactly one entry is verified everywhere; IDs that match nothing stay unverified; IDs on two entries, twice in the file, or with a lower amount are marked Suspect. Failed, refunded and pending gateway rows are left out.</p>
    <input ref={fileRef} type="file" accept=".csv,.xlsx,text/csv" className="hidden" onChange={e => void pick(e.target.files?.[0])} />
    <Button variant="outline" onClick={() => fileRef.current?.click()}><FileUp className="size-4" />{sheet ? `Change file (${sheet.name})` : "Choose gateway file"}</Button>
    <ErrorNote error={err} />
    {sheet && cols && <div className="mt-4 grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">{colSelect("txn", "Transaction ID column")}{colSelect("utr", "Bank ref / UTR column")}{colSelect("amount", "Amount column")}{colSelect("status", "Status column")}{colSelect("date", "Date column")}{colSelect("payer", "Payer column")}</div>
      <p className="text-sm">{sheet.rows.length} rows in file · <b>{prepared?.rows.length ?? 0}</b> transaction IDs to match · {prepared?.skipped ?? 0} left out (blank, failed, refunded or pending){dupes.size ? <> · <span className="text-destructive">{dupes.size} repeated in the file (will be Suspect)</span></> : null}</p>
      <ErrorNote error={upload.error} />
      <Button className="justify-self-start" disabled={upload.isPending || !prepared?.rows.length || cols.txn < 0} onClick={() => upload.mutate(undefined)}><Upload className="size-4" />{upload.isPending ? "Matching…" : "Upload & verify"}</Button>
    </div>}
    <div className="mt-5 grid gap-2 border-t border-border pt-4">
      <h3 className="text-sm font-semibold">Bulk entry — type or paste transaction IDs</h3>
      <p className="text-xs text-muted-foreground">One transaction ID per line. You may add the amount after a comma, tab or space (e.g. <span className="font-mono">pay_ABC123, 599</span>). The same matching rules as the file upload apply.</p>
      <textarea aria-label="Transaction IDs, one per line" className={`${areaCls} min-h-32 font-mono`} value={pasted} onChange={e => setPasted(e.target.value)} placeholder={"pay_TzdVig3qDzscOv, 599\n261118070100035 599"} />
      {pasted.trim() && <p className="text-sm"><b>{typed.rows.length}</b> transaction IDs{typed.skipped ? ` · ${typed.skipped} line(s) too short, left out` : ""}{typedDupes.size ? <> · <span className="text-destructive">{typedDupes.size} repeated (will be Suspect)</span></> : null}</p>}
      {!sheet && <ErrorNote error={upload.error} />}
      <Button className="justify-self-start" disabled={upload.isPending || !typed.rows.length} onClick={() => upload.mutate({ name: `Bulk entry ${new Date().toLocaleString("en-IN")}`, rows: typed.rows })}><BadgeCheck className="size-4" />{upload.isPending ? "Matching…" : `Verify ${typed.rows.length || ""} ID${typed.rows.length === 1 ? "" : "s"}`}</Button>
    </div>
    {result && <div className="mt-5 grid gap-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {([["Verified now", result.totals.matched, "success"], ["Already verified", result.totals.already_verified, "info"], ["Suspect", result.totals.suspect, "danger"], ["No match (stay unverified)", result.totals.unmatched, "muted"]] as const).map(([l, n, t]) => <div key={l} className="dash-card p-3"><p className="text-xs text-muted-foreground">{l}</p><p className="mt-1 text-2xl font-bold" style={{ color: t === "muted" ? undefined : t === "info" ? "var(--primary)" : `var(--dash-${t})` }}>{n}</p></div>)}
      </div>
      {result.problems.length > 0 && <Table exportName="gateway-suspect-unmatched" head={["Transaction ID", "Result", "Why", "Amount", "Payer"]}>{result.problems.map((p, i) => <tr key={`${p.txn_id}-${i}`} className="border-b border-border"><Td className="font-mono text-xs">{p.txn_id}</Td><Td>{p.result === "suspect" ? <Pill tone="danger">Suspect</Pill> : <Pill>No match</Pill>}</Td><Td className="text-xs">{p.reason}</Td><Td>{p.amount != null ? inr(p.amount) : "—"}</Td><Td className="text-xs">{p.payer || "—"}</Td></tr>)}</Table>}
    </div>}
    {!!imports.data?.length && <div className="mt-5"><h3 className="mb-2 text-sm font-semibold">Recent uploads</h3><Table exportName="gateway-uploads" head={["File", "Uploaded", "Rows", "Verified", "Already", "Suspect", "No match"]}>{imports.data.map(i => <tr key={i.id} className="border-b border-border"><Td className="text-xs">{i.file_name || "—"}</Td><Td className="whitespace-nowrap text-xs">{when(i.created_at)}</Td><Td>{i.total_rows}</Td><Td>{i.matched}</Td><Td>{i.already_verified}</Td><Td>{i.suspect}</Td><Td>{i.unmatched}</Td></tr>)}</Table></div>}
  </Panel>;
}
