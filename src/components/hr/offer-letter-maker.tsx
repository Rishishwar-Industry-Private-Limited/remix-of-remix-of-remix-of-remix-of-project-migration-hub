import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileText, Plus, Printer, Save, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { OFFER_TEMPLATES, inr, salaryBreakup } from "@/lib/hr/offer-letter";
import { letterRpc } from "@/lib/letter-gard/api";
import {
  isNumberField,
  normalizedOffer,
  offerSnapshotSchema,
  type OfferSnapshot,
} from "@/lib/letter-gard/offers";
import { offerBody, wrapLetter } from "@/lib/letter-gard/document";
import { archiveLetterPdf, downloadLetterBlob, letterPdf } from "@/lib/letter-gard/pdf-browser";
import type { LetterRecord } from "@/lib/letter-gard/rules";
import { OfferSearch } from "@/components/letter-gard/offer-search";
const input = "mt-1 h-10 w-full rounded-md border border-border bg-background px-3 text-sm";
const today = () => new Date().toISOString().slice(0, 10);
export function OfferLetterMaker({
  initialLetter,
  onSaved,
  showLibrary = true,
}: {
  initialLetter?: LetterRecord;
  onSaved?: () => void;
  showLibrary?: boolean;
}) {
  const qc = useQueryClient();
  const [active, setActive] = useState<LetterRecord | null>(initialLetter ?? null);
  const [tid, setTid] = useState("provisional-bde");
  const t = OFFER_TEMPLATES.find((x) => x.id === tid) ?? OFFER_TEMPLATES[0];
  const [form, setForm] = useState<Record<string, string>>({ date: today() });
  const [gross, setGross] = useState("25000");
  const [doc, setDoc] = useState("");
  const [busy, setBusy] = useState(false);
  const [pdf, setPdf] = useState<Blob | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const saved = useQuery({
    queryKey: ["saved-offers"],
    queryFn: () => letterRpc<LetterRecord[]>("letter_gard_offers"),
    retry: false,
    enabled: showLibrary,
  });
  const snapshot = useMemo<OfferSnapshot>(
    () => ({
      template_id: offerSnapshotSchema.shape.template_id.parse(tid),
      gross: Number(gross) || 0,
      form,
    }),
    [tid, gross, form],
  );
  const reopen = (l: LetterRecord) => {
    const s = offerSnapshotSchema.safeParse(l.offer_snapshot);
    if (!s.success) {
      toast.error("Saved template unavailable");
      return;
    }
    setActive(l);
    setTid(s.data.template_id);
    setForm(s.data.form);
    setGross(String(s.data.gross));
  };
  useEffect(() => {
    if (initialLetter) reopen(initialLetter);
  }, [initialLetter]);
  useEffect(() => {
    let live = true;
    setPdf(null);
    void offerBody(snapshot, active ?? undefined)
      .then((body) => {
        if (live)
          setDoc(
            wrapLetter(
              body,
              `Offer letter — ${form["name"] ?? ""}`,
              active?.status ?? "draft",
              active?.letter_number ?? null,
              active?.reference_number ?? null,
            ),
          );
      })
      .catch(() => {
        if (live) setDoc("");
      });
    return () => {
      live = false;
    };
  }, [snapshot, active]);
  if (!t) return null;
  const g = Number(gross) || 0,
    b = salaryBreakup(g),
    locked = Boolean(active && !["draft", "rejected"].includes(active.status));
  const dirty = Boolean(active?.offer_snapshot && JSON.stringify(normalizedOffer(snapshot)) !== JSON.stringify(normalizedOffer(active.offer_snapshot)));
  const missing =
    !form["name"]?.trim() || (tid === "social-media-manager" && !form["joining"]?.trim());
  const refresh = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["saved-offers"] }),
      qc.invalidateQueries({ queryKey: ["letter-gard"] }),
      qc.invalidateQueries({ queryKey: ["letter-analytics"] }),
    ]);
    onSaved?.();
  };
  async function save() {
    setBusy(true);
    try {
      const s = normalizedOffer(snapshot),
        body = await offerBody(s),
        plain = new DOMParser().parseFromString(body, "text/html").body.textContent ?? "";
      const id = await letterRpc<string>("letter_gard_save", {
        _id: active?.id ?? null,
        _data: {
          direction: "outgoing",
          title: t?.name ?? "Offer letter",
          party: s.form["name"],
          department: "HR",
          category: "Employment",
          letter_type: "Offer letter",
          issue_date: s.form["date"] || today(),
          valid_until: s.form["valid_until"] ?? "",
          content: plain,
          offer_snapshot: s,
        },
      });
      const records = await letterRpc<LetterRecord[]>("letter_gard_offers");
      const row = records.find((l) => l.id === id);
      if (row) setActive(row);
      await refresh();
      toast.success("Offer letter saved");
      if (row) {
        try {
          const blob = await letterPdf(wrapLetter(await offerBody(s, row), row.title, row.status));
          await archiveLetterPdf(row, blob);
        } catch {
          toast.info("Letter saved. PDF archive / Drive copy is pending setup.");
        }
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Letter could not be saved");
    } finally {
      setBusy(false);
    }
  }
  async function prepare() {
    setBusy(true);
    try {
      setPdf(await letterPdf(doc));
    } catch {
      toast.error("PDF could not be prepared. Print / Save PDF is still available.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-5 border-y border-border py-5" aria-label="Offer letter maker">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold">
            <FileText className="size-4 text-primary" />
            Offer letter maker
          </h3>
          {active && (
            <p className="mt-1 break-words text-xs text-muted-foreground">
              {active.status.toUpperCase()} ·{" "}
              {active.letter_number ?? "Number issued after Admin approval"}
            </p>
          )}
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setActive(null);
            setForm({ date: today() });
            setGross("25000");
          }}
        >
          <Plus className="size-4" />
          New offer
        </Button>
      </header>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="min-w-0 text-sm font-semibold">
          Template
          <select
            className={input}
            disabled={locked}
            value={tid}
            onChange={(e) => setTid(e.target.value)}
          >
            {OFFER_TEMPLATES.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0 text-sm font-semibold">
          Monthly gross salary (₹)
          <Input
            type="number"
            min={0}
            max={10000000}
            disabled={locked}
            className="mt-1"
            value={gross}
            onChange={(e) => setGross(e.target.value)}
          />
        </label>
        {t.fields
          .filter((f) => !isNumberField(f.key))
          .map((f) => (
            <label key={f.key} className="min-w-0 text-sm font-semibold">
              {f.label}
              <Input
                disabled={locked}
                type={f.type ?? "text"}
                className="mt-1"
                value={form[f.key] ?? f.default ?? ""}
                placeholder={f.hint}
                onChange={(e) => setForm((x) => ({ ...x, [f.key]: e.target.value }))}
              />
            </label>
          ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="py-2">Salary component</th>
              <th>Monthly</th>
              <th>Annual</th>
            </tr>
          </thead>
          <tbody>
            {b.rows.map((r) => (
              <tr key={r.label} className="border-t border-border">
                <td className="py-1">{r.label}</td>
                <td className="tabular-nums">₹{inr(r.monthly, 2)}</td>
                <td className="tabular-nums">₹{inr(r.annual, 2)}</td>
              </tr>
            ))}
            {[
              ["Gross", b.gross, b.grossAnnual],
              ["Deduction", b.deduction, b.deductionAnnual],
              ["Net in-hand", b.net, b.netAnnual],
            ].map(([label, m, a]) => (
              <tr key={label} className="border-t border-border font-semibold">
                <td className="py-1">{label}</td>
                <td>₹{inr(Number(m), 2)}</td>
                <td>₹{inr(Number(a), 2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2">
        {!locked && (
          <Button disabled={busy || missing || !doc} onClick={() => void save()}>
            <Save className="size-4" />
            Save draft
          </Button>
        )}
        {active?.status === "draft" && (
          <Button
            variant="outline"
            disabled={busy || dirty}
            onClick={async () => {
              setBusy(true);
              try {
                await letterRpc("letter_gard_act", { _id: active.id, _action: "submit" });
                setActive({ ...active, status: "pending" });
                await refresh();
                toast.success("Sent for Admin approval");
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Submission failed");
              } finally {
                setBusy(false);
              }
            }}
          >
            <Send className="size-4" />
            Send for approval
          </Button>
        )}
        <Button
          variant="outline"
          disabled={busy || missing || !doc}
          onClick={() => frame.current?.contentWindow?.print()}
        >
          <Printer className="size-4" />
          Print / Save PDF
        </Button>
        {pdf ? (
          <Button
            variant="outline"
            onClick={() =>
              downloadLetterBlob(pdf, active?.letter_number ?? `Offer_${form["name"] ?? "draft"}`)
            }
          >
            <Download className="size-4" />
            Download PDF
          </Button>
        ) : (
          <Button
            variant="outline"
            disabled={busy || missing || !doc}
            onClick={() => void prepare()}
          >
            <Download className="size-4" />
            {busy ? "Preparing…" : "Prepare PDF"}
          </Button>
        )}
      </div>
      {doc && (
        <iframe
          ref={frame}
          title="Offer letter preview"
          sandbox="allow-same-origin allow-modals"
          srcDoc={doc}
          className="h-[70dvh] w-full border border-border bg-background"
        />
      )}
      {showLibrary && (
        <div className="space-y-4 border-t border-border pt-5">
          <h3 className="font-semibold">Saved offer letters</h3>
          <OfferSearch
            onOpen={(id) => {
              const l = saved.data?.find((x) => x.id === id);
              if (l) reopen(l);
              else toast.info("Open the matching letter from Letter Gard.");
            }}
          />
          {saved.isError ? (
            <p className="text-sm text-muted-foreground">
              Saved letters will be available after Letter Gard setup.
            </p>
          ) : saved.data?.length ? (
            <div className="divide-y divide-border">
              {saved.data.map((l) => (
                <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div className="min-w-0">
                    <p className="break-words font-semibold">{l.party}</p>
                    <p className="break-words text-xs text-muted-foreground">
                      {l.title} · {l.status} · {l.letter_number ?? "Not issued"}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => reopen(l)}>
                    <FileText className="size-4" />
                    Reopen
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No saved offer letters.</p>
          )}
        </div>
      )}
    </section>
  );
}
