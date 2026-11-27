import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  BarChart3,
  Check,
  FileText,
  Inbox,
  Plus,
  Printer,
  RefreshCw,
  Send,
  ShieldCheck,
  Undo2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { letterRpc, type LetterWorkspaceData } from "@/lib/letter-gard/api";
import { canEditLetter, type LetterRecord } from "@/lib/letter-gard/rules";
import { supabase } from "@/integrations/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { OfferLetterMaker } from "@/components/hr/offer-letter-maker";
import { OfferSearch } from "./offer-search";
import { LetterAnalytics } from "./analytics";
import { LetterPdfButton } from "./pdf-button";
import { LetterAttachments } from "./attachments";
import { savedLetterDocument } from "@/lib/letter-gard/document";
import { SignatoriesAdmin } from "./signatories";
import { CategoryField, LetterCategoriesAdmin, LetterDeskSummary, LetterNumberingAdmin } from "./letter-settings";
import { listSignatories } from "@/lib/letter-gard/signatories";
import { LetterComposer } from "./composer";
import { LetterApproval } from "./approval";
import { SendLetter } from "./send-letter";
import { CompanyProfileEditor } from "./company-profile";
import { SignatureStudio } from "./signature-studio";
import { DeliveryFields, deliveryFormData } from "./delivery-records";
import { canReplaceLetter } from "@/lib/letter-gard/issue-policy";
import { downloadLetterDocx } from "@/lib/letter-gard/docx-browser";
import { Copy, Trash2 } from "lucide-react";
import { TemplateAccess } from "./template-access";
import { LetterVersions } from "./versions";
const dateText = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-IN") : "—");
function Field({
  label,
  name,
  value = "",
  type = "text",
  required = false,
}: {
  label: string;
  name: string;
  value?: string;
  type?: string;
  required?: boolean;
}) {
  return (
    <div className="grid min-w-0 gap-1.5">
      <Label htmlFor={`lg-${name}`}>{label}</Label>
      <Input
        id={`lg-${name}`}
        name={name}
        type={type}
        defaultValue={value}
        required={required}
        maxLength={250}
      />
    </div>
  );
}
export type LetterTab = "desk" | "outgoing" | "incoming" | "access" | "signers" | "categories" | "numbering" | "offers" | "analytics" | "company" | "signature";
export function LetterGard({ view }: { view?: LetterTab } = {}) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["letter-gard"],
    queryFn: () => letterRpc<LetterWorkspaceData>("letter_gard_workspace"),
    retry: false,
  });
  const [tab, setTab] = useState<LetterTab>(view ?? "outgoing");
  const dir = tab === "desk" ? "outgoing" : tab;
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<LetterRecord | "new" | null>(null);
  const [selected, setSelected] = useState<LetterRecord | null>(null);
  const [decision, setDecision] = useState<{ id: string; action: string } | null>(null);
  const [approving, setApproving] = useState<LetterRecord | null>(null);
  const [replacing, setReplacing] = useState<LetterRecord | null>(null);
  const [duplicating, setDuplicating] = useState<LetterRecord | null>(null);
  const mutation = useMutation({
    mutationFn: (f: () => Promise<unknown>) => f(),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["letter-gard"] });
      void qc.invalidateQueries({ queryKey: ["letter-gard-events"] });
      void qc.invalidateQueries({ queryKey: ["saved-offers"] });
      void qc.invalidateQueries({ queryKey: ["letter-analytics"] });
      toast.success("Saved");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["letter-gard"] }); };
  const run = (f: () => Promise<unknown>) => mutation.mutate(f);
  if (q.isPending)
    return (
      <p role="status" className="p-5 text-sm text-muted-foreground">
        Loading Letter Gard…
      </p>
    );
  if (q.isError)
    return (
      <div className="space-y-3 p-5">
        <h2 className="text-xl font-bold">Letter Gard</h2>
        <p role="alert" className="text-sm text-muted-foreground">
          {q.error.message}
        </p>
        <Button variant="outline" onClick={() => void q.refetch()}>
          <RefreshCw className="size-4" />
          Try again
        </Button>
      </div>
    );
  const data = q.data;
  if (!data?.allowed)
    return (
      <div className="p-5">
        <h2 className="text-xl font-bold">Letter Gard</h2>
        <p className="mt-3 text-sm text-muted-foreground">
          Access required. Ask Administrator for Letter Gard access.
        </p>
      </div>
    );
  const visible = data.letters.filter((l) => !l.deleted_at);
  const rows = visible.filter(
    (l) =>
      l.direction === dir &&
      (filter === "all" || l.status === filter) &&
      [l.title, l.party, l.letter_number, l.reference_number, l.external_reference].some((v) =>
        v?.toLowerCase().includes(search.toLowerCase()),
      ),
  );
  const edit = editing && editing !== "new" ? editing : null;
  return (
    <div className="min-w-0 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase text-primary">Correspondence register</p>
          <h2 className="mt-1 text-2xl font-bold">Letter Gard</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link to="/verify" hash="letters">
              <ShieldCheck className="size-4" />
              Verify
            </Link>
          </Button>
          <Button onClick={() => setEditing("new")}>
            <Plus className="size-4" />
            {tab === "incoming" ? "Receive letter" : "New letter"}
          </Button>
        </div>
      </header>
      {!view && <div
        className="flex flex-wrap gap-2 border-b border-border pb-3"
        role="tablist"
        aria-label="Letter register"
      >
        {(
          [
            "outgoing",
            "incoming",
            "analytics",
            "signature",
            ...(data.hr ? (["offers"] as const) : []),
            ...(data.admin ? (["company", "access", "signers", "categories", "numbering"] as const) : []),
          ] as const
        ).map((t) => (
          <Button
            key={t}
            role="tab"
            aria-selected={tab === t}
            variant={tab === t ? "default" : "ghost"}
            onClick={() => setTab(t)}
          >
            {t === "outgoing" ? (
              <Send className="size-4" />
            ) : t === "incoming" ? (
              <Inbox className="size-4" />
            ) : t === "analytics" ? (
              <BarChart3 className="size-4" />
            ) : (
              <ShieldCheck className="size-4" />
            )}
            {t === "company" ? "Company profile" : t === "signature" ? "My signature & stamp" : t === "offers"
              ? "Offer letters"
              : t === "analytics"
                ? "Analytics"
                : t === "access"
                  ? "Access"
                  : t === "signers"
                  ? "Signing authorities"
                  : t === "categories"
                  ? "Categories"
                  : t === "numbering"
                  ? "Number prefixes"
                  : t === "incoming"
                    ? "Received"
                    : "Outgoing"}
          </Button>
        ))}
      </div>}
      {tab === "company" ? (
        <CompanyProfileEditor initial={data.company} onSaved={refresh} />
      ) : tab === "signature" ? (
        <SignatureStudio contact={data.current_user} initial={data.signature} onSaved={refresh} />
      ) : tab === "offers" ? (
        <OfferLetterMaker />
      ) : tab === "analytics" ? (
        <LetterAnalytics />
      ) : tab === "signers" ? (
        <SignatoriesAdmin />
      ) : tab === "categories" ? (
        <LetterCategoriesAdmin />
      ) : tab === "numbering" ? (
        <LetterNumberingAdmin />
      ) : tab === "access" ? (
        <div className="space-y-4">
          <h3 className="font-semibold">Additional staff access</h3>
          <p className="text-sm text-muted-foreground">
            Administrator, HR and Accounts/Finance have access through their department.
          </p>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const email = String(new FormData(e.currentTarget).get("email"));
              run(() => letterRpc("letter_gard_grant", { _email: email, _active: true }));
            }}
          >
            <Field label="Existing staff email" name="email" type="email" required />
            <Button disabled={mutation.isPending}>
              <Plus className="size-4" />
              Give access
            </Button>
          </form>
          <div className="divide-y divide-border">
            {data.access.map((a) => (
              <div
                key={a.user_id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0 break-words">
                  <p className="font-semibold">{a.full_name}</p>
                  <p className="text-xs text-muted-foreground">{a.email}</p>
                </div>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={a.layout_options} onChange={(e) => run(() => letterRpc("letter_gard_layout_access", { _user_id: a.user_id, _enabled: e.target.checked }))} />With/without letterhead PDF</label>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={mutation.isPending}
                  onClick={() => {
                    if (
                      window.confirm(
                        `Remove Letter Gard access for ${a.email}? Department access is unchanged.`,
                      )
                    )
                      run(() =>
                        letterRpc("letter_gard_grant", { _email: a.email, _active: false }),
                      );
                  }}
                >
                  <X className="size-4" />
                  Remove
                </Button>
              </div>
            ))}
          </div>
          <TemplateAccess workspace={data} onSaved={refresh} />
        </div>
      ) : (
        <>
          {tab === "desk" && <LetterDeskSummary letters={visible} />}
          {data.hr && dir === "outgoing" && (
            <OfferSearch
              onOpen={(id) => {
                const l = data.letters.find((x) => x.id === id);
                if (l) setSelected(l);
              }}
            />
          )}
          <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_200px]">
            <Input
              aria-label="Search letters"
              placeholder="Search subject, person, letter or reference"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              aria-label="Letter status"
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">All statuses</option>
              {["draft", "pending", "approved", "rejected", "revoked"].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["Total", visible.filter((l) => l.direction === dir).length],
              [
                "Waiting for Admin",
                visible.filter((l) => l.direction === dir && l.status === "pending").length,
              ],
              [
                "Approved",
                visible.filter((l) => l.direction === dir && l.status === "approved").length,
              ],
              [
                "Revoked",
                visible.filter((l) => l.direction === dir && l.status === "revoked").length,
              ],
            ].map(([label, count]) => (
              <div key={label} className="border-l-2 border-primary px-3 py-2">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{count}</p>
              </div>
            ))}
          </div>
          {rows.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No {tab === "incoming" ? "received" : "outgoing"} letters found.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="border-b border-border text-xs text-muted-foreground">
                  <tr>
                    {["Subject / party", "Letter / reference", "Date", "Status", "Actions"].map(
                      (t) => (
                        <th key={t} className="px-3 py-3 font-semibold">
                          {t}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((l) => (
                    <tr key={l.id} className="border-b border-border">
                      <td className="max-w-64 break-words px-3 py-4">
                        <Button
                          variant="link"
                          className="h-auto max-w-full justify-start whitespace-normal p-0 text-left"
                          onClick={() => setSelected(l)}
                        >
                          {l.title}
                        </Button>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {l.party} · {l.category}
                        </p>
                        {l.external_reference && (
                          <p className="mt-1 text-xs">Sender ref: {l.external_reference}</p>
                        )}
                      </td>
                      <td className="px-3 py-4 text-xs">
                        <p className="font-mono">{l.letter_number ?? "Awaiting Admin approval"}</p>
                        <p className="mt-1 font-mono text-muted-foreground">
                          {l.reference_number ?? "—"}
                        </p>
                      </td>
                      <td className="px-3 py-4 text-xs">
                        {l.letter_number ? dateText(l.issue_date) : "On approval"}
                        {l.release_date && <p className="mt-1 text-muted-foreground">Release {dateText(l.release_date)}</p>}
                        {l.received_date && (
                          <p className="mt-1 text-muted-foreground">
                            Received {dateText(l.received_date)}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-4">
                        <span className="text-xs font-semibold uppercase">{l.status}</span>
                        {l.dispatched_at && (
                          <p className="mt-1 text-xs text-muted-foreground">
                            Sent · {l.dispatch_mode}
                          </p>
                        )}
                        {l.note && (
                          <p className="mt-1 max-w-40 break-words text-xs text-muted-foreground">
                            {l.note}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-4">
                        <div className="flex max-w-64 flex-wrap gap-1">
                          {canEditLetter(l.status) &&
                            (data.admin || l.created_by === data.user_id) && (
                              <Button size="sm" variant="outline" onClick={() => setEditing(l)}>
                                <FileText className="size-3.5" />
                                Edit
                              </Button>
                            )}
                          {l.status === "draft" &&
                            (data.admin || l.created_by === data.user_id) && (
                              <Button
                                size="sm"
                                disabled={mutation.isPending}
                                onClick={() =>
                                  run(() =>
                                    letterRpc("letter_gard_act", { _id: l.id, _action: "submit" }),
                                  )
                                }
                              >
                                <Send className="size-3.5" />
                                Submit
                              </Button>
                            )}
                          {data.admin && l.status === "pending" && (
                            <>
                              <Button
                                size="sm"
                                disabled={mutation.isPending}
                                onClick={() => setApproving(l)}
                              >
                                <Check className="size-3.5" />
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setDecision({ id: l.id, action: "reject" })}
                              >
                                <X className="size-3.5" />
                                Reject
                              </Button>
                            </>
                          )}
                          {data.admin && l.status === "approved" && (
                            <>
                            {canReplaceLetter(data.admin, l.status, l.approved_at) && <Button size="sm" variant="outline" onClick={() => setReplacing(l)}><RefreshCw className="size-3.5" />Replace</Button>}
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setDecision({ id: l.id, action: "revoke" })}
                            >
                              <Undo2 className="size-3.5" />
                              Revoke
                            </Button>
                            </>
                          )}
                          {data.admin && <Button size="sm" variant="outline" onClick={() => setDecision({ id: l.id, action: "delete" })}><Trash2 className="size-3.5" />Delete</Button>}
                          {l.direction === "outgoing" && !l.offer_snapshot && <Button size="sm" variant="ghost" onClick={() => setDuplicating(l)}><Copy className="size-3.5" />Duplicate</Button>}
                          <SendLetter letter={l} onSent={refresh} />
                          {l.status === "approved" && l.direction === "outgoing" && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setDecision({ id: l.id, action: "dispatch" })}
                            >
                              <Send className="size-3.5" />
                              Dispatch
                            </Button>
                          )}
                          <LetterPdfButton key={l.id + "-" + l.status + "-" + (l.revision ?? 1)} letter={l} layoutChoice={data.can_choose_letterhead} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-7xl">
          <DialogHeader>
            <DialogTitle>
              {edit
                ? "Edit letter"
                : tab === "incoming"
                  ? "Receive a letter"
                  : "New outgoing letter"}
            </DialogTitle>
          </DialogHeader>
          {(edit?.offer_snapshot || (!edit && tab !== "incoming")) ? (edit?.offer_snapshot ? (
            <OfferLetterMaker
              initialLetter={edit}
              showLibrary={false}
              onSaved={() => {
                setEditing(null);
                void q.refetch();
              }}
            />
          ) : <LetterComposer workspace={data} letter={null} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />) : edit && edit.direction === "outgoing" ? (
            <LetterComposer workspace={data} letter={edit} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />
          ) : (
            <form
              className="space-y-4"
              onSubmit={async (e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                const isNewIncoming = !edit && tab === "incoming";
                const entries = Object.fromEntries(
                  Array.from(formData.entries()).filter(([k]) => !k.startsWith("delivery_")),
                );
                const { signatory_id: chosen, ...payload } = entries;
                try {
                  const receivingData = isNewIncoming ? deliveryFormData(formData) : null;
                  await mutation.mutateAsync(async () => {
                    const id = await letterRpc<string>("letter_gard_save", { _id: edit?.id ?? null, _data: payload });
                    if (isNewIncoming && id && receivingData) {
                      await letterRpc("letter_gard_record_delivery", { _id: id, _data: receivingData });
                    }
                    const next = typeof chosen === "string" && chosen ? chosen : null;
                    if (data.admin && (id || edit?.id) && next !== (edit?.signatory_id ?? null))
                      await letterRpc("letter_gard_set_signatory", { _id: id || edit?.id, _signatory: next });
                  });
                  setEditing(null);
                } catch (err) {
                  if (err instanceof Error && err.name === "ZodError") {
                    toast.error("Please fill all required receiving details");
                  }
                }
              }}
            >
              <input
                type="hidden"
                name="direction"
                value={edit?.direction ?? (tab === "incoming" ? "incoming" : "outgoing")}
              />
              <Field label="Subject" name="title" value={edit?.title ?? ""} required />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label={
                    edit?.direction === "incoming" || (!edit && tab === "incoming")
                      ? "Sender / organisation"
                      : "Recipient / organisation"
                  }
                  name="party"
                  value={edit?.party ?? ""}
                  required
                />
                <Field label="Department" name="department" value={edit?.department ?? ""} />
                <CategoryField value={edit?.category ?? "General"} />
                <Field
                  label="Letter type"
                  name="letter_type"
                  value={edit?.letter_type ?? "Official letter"}
                  required
                />
                <Field
                  label="Issue date"
                  name="issue_date"
                  type="date"
                  value={edit?.issue_date ?? new Date().toISOString().slice(0, 10)}
                  required
                />
                <Field
                  label="Valid until (optional)"
                  name="valid_until"
                  type="date"
                  value={edit?.valid_until ?? ""}
                />
                {(edit?.direction === "incoming" || (!edit && tab === "incoming")) && (
                  <>
                    <Field
                      label="Received date"
                      name="received_date"
                      type="date"
                      value={edit?.received_date ?? new Date().toISOString().slice(0, 10)}
                      required
                    />
                    <Field
                      label="Sender's reference number"
                      name="external_reference"
                      value={edit?.external_reference ?? ""}
                    />
                  </>
                )}
              </div>
              {data.admin && (edit?.direction ?? tab) !== "incoming" && (
                <SignerSelect value={edit?.signatory_id ?? ""} />
              )}
              <div className="grid gap-1.5">
                <Label htmlFor="lg-content">Letter content</Label>
                <Textarea
                  id="lg-content"
                  name="content"
                  defaultValue={edit?.content ?? ""}
                  className="min-h-60"
                  maxLength={100000}
                  required
                />
              </div>
              {!edit && tab === "incoming" && (
                <DeliveryFields incoming handler={data.current_user?.name ?? ""} />
              )}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
                <Button disabled={mutation.isPending}>
                  {!edit && tab === "incoming" ? "Save & generate receipt slip" : "Save draft"}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(approving)} onOpenChange={(open) => { if (!open) setApproving(null); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl"><DialogHeader><DialogTitle>Sign and approve letter</DialogTitle></DialogHeader>{approving && <LetterApproval letter={approving} workspace={data} onApproved={() => { setApproving(null); refresh(); }} />}</DialogContent>
      </Dialog>
      <Dialog open={Boolean(replacing || duplicating)} onOpenChange={(open) => { if (!open) { setReplacing(null); setDuplicating(null); } }}>
        <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-7xl"><DialogHeader><DialogTitle>{replacing ? "Replace approved letter" : "Duplicate as new draft"}</DialogTitle></DialogHeader>{(replacing || duplicating) && <LetterComposer workspace={data} letter={replacing ?? duplicating} replace={Boolean(replacing)} duplicate={Boolean(duplicating)} onCancel={() => { setReplacing(null); setDuplicating(null); }} onSaved={() => { setReplacing(null); setDuplicating(null); refresh(); }} />}</DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(decision)}
        onOpenChange={(open) => {
          if (!open) setDecision(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {decision?.action === "delete" ? "Delete letter" : decision?.action === "dispatch"
                ? "Dispatch details"
                : decision?.action === "revoke"
                  ? "Revoke letter"
                  : "Reject letter"}
            </DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!decision) return;
              const note = String(new FormData(e.currentTarget).get("note"));
              try {
                await mutation.mutateAsync(() => decision.action === "delete" ? letterRpc("letter_gard_delete", { _id: decision.id, _reason: note }) :
                  letterRpc("letter_gard_act", {
                    _id: decision.id,
                    _action: decision.action,
                    _note: note,
                  }),
                );
                setDecision(null);
              } catch {
                /* keep reason */
              }
            }}
          >
            <Field
              label={
                decision?.action === "dispatch" ? "Dispatch mode / tracking reference" : "Reason"
              }
              name="note"
              required
            />
            <Button disabled={mutation.isPending}>Confirm</Button>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{selected?.title}</DialogTitle>
          </DialogHeader>
          {selected && (
            <LetterDetail letter={data.letters.find((l) => l.id === selected.id) ?? selected} layoutChoice={data.can_choose_letterhead} />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
function LetterDetail({ letter: l, layoutChoice }: { letter: LetterRecord; layoutChoice: boolean }) {
  const doc = useQuery({
    queryKey: ["letter-document", l.id, l.status, l.revision, l.updated_at],
    queryFn: () => savedLetterDocument(l),
  });
  const q = useQuery({
    queryKey: ["letter-gard-events", l.id],
    queryFn: async () => {
      const { data, error } = await (supabase as unknown as SupabaseClient)
        .from("letter_gard_events")
        .select("id,action,note,created_at")
        .eq("letter_id", l.id)
        .order("created_at");
      if (error) throw error;
      return data as { id: string; action: string; note: string; created_at: string }[];
    },
  });
  return (
    <div className="space-y-5">
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        {[
          ["Letter number", l.letter_number ?? "Not issued"],
          ["Reference", l.reference_number ?? "Not issued"],
          ["Party", l.party],
          ["Status", l.status],
          ["Issued", l.letter_number ? dateText(l.issue_date) : "On approval"],
          ["Release", dateText(l.release_date ?? null)],
          ["Version", String(l.revision ?? 1)],
          ["Department", l.department],
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="break-words font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      {doc.data && (
        <iframe
          title="Saved letter preview"
          sandbox="allow-same-origin allow-modals"
          srcDoc={doc.data}
          className="h-[60dvh] w-full border border-border"
        />
      )}
      <div className="flex flex-wrap gap-2">
        <LetterPdfButton key={l.id + "-" + l.status + "-" + (l.revision ?? 1)} letter={l} layoutChoice={layoutChoice} />
        <Button variant="outline" onClick={() => void downloadLetterDocx(l, true).catch(() => toast.error("DOCX could not be prepared"))}><FileText className="size-4" />Download DOCX</Button>
        {layoutChoice && <Button variant="outline" onClick={() => void downloadLetterDocx(l, false).catch(() => toast.error("DOCX could not be prepared"))}><FileText className="size-4" />DOCX without letterhead</Button>}
        <Button
          variant="outline"
          onClick={() => {
            if (doc.data) printLetter(doc.data);
          }}
        >
          <Printer className="size-4" />
          Print / Save PDF
        </Button>
      </div>
      <LetterAttachments letter={l} />
      <LetterVersions letter={l} />
      <h3 className="font-semibold">History</h3>
      {q.isError ? (
        <p className="text-sm text-destructive">History unavailable</p>
      ) : (
        <ol className="space-y-2 text-xs">
          {q.data?.map((e) => (
            <li key={e.id} className="border-l-2 border-border pl-3">
              <b>{e.action}</b> · {new Date(e.created_at).toLocaleString("en-IN")}
              {e.note && <p className="mt-1 text-muted-foreground">{e.note}</p>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
function printLetter(html: string) {
  const frame = document.createElement("iframe");
  frame.title = "Letter print";
  frame.hidden = true;
  frame.srcdoc = html;
  frame.onload = async () => {
    await frame.contentDocument?.fonts.ready;
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 60000);
  };
  document.body.append(frame);
}

function SignerSelect({ value }: { value: string }) {
  const q = useQuery({ queryKey: ["letter-signatories", "active"], queryFn: () => listSignatories(), retry: false });
  return (
    <div className="grid gap-1.5">
      <Label htmlFor="lg-signatory">Signed by</Label>
      <select id="lg-signatory" name="signatory_id" defaultValue={value} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
        <option value="">Person issuing the letter (default)</option>
        {(q.data ?? []).map((s) => (
          <option key={s.id} value={s.id}>On behalf of {s.name}{s.designation ? ` — ${s.designation}` : ""}</option>
        ))}
      </select>
      <p className="text-xs text-muted-foreground">Add or remove signing authorities in the "Signing authorities" tab.</p>
    </div>
  );
}
