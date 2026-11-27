import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck, ShieldAlert } from "lucide-react";
import { SlipDownload } from "@/components/letter-gard/delivery-records";
import { deliveryLabels } from "@/lib/letter-gard/slip";
import { getPublicDeliverySlip } from "@/lib/letter-gard/slip.functions";
import type { DeliverySlip } from "@/lib/letter-gard/logistics";

export const Route = createFileRoute("/delivery-slip")({
  // Token-specific private slips; not a page for search engines.
  staticData: { sitemap: false },
  validateSearch: (s: Record<string, unknown>): { token: string } => ({
    token: typeof s["token"] === "string" && /^[a-f0-9]{64}$/i.test(s["token"]) ? s["token"].toLowerCase() : "",
  }),
  head: () => ({
    meta: [
      { title: "Receiving & Dispatch Slip | RILOYD" },
      { name: "description", content: "View and download your official RILOYD receiving acknowledgement or dispatch slip." },
      { property: "og:title", content: "Receiving & Dispatch Slip | RILOYD" },
      { property: "og:description", content: "Official RILOYD receiving acknowledgement and dispatch slip download." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DeliverySlipPage,
});

function DeliverySlipPage() {
  const { token } = Route.useSearch();
  const fetchSlip = useServerFn(getPublicDeliverySlip);
  const [slip, setSlip] = useState<DeliverySlip | null | undefined>(undefined);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) {
      setSlip(null);
      return;
    }
    let alive = true;
    setSlip(undefined);
    setError("");
    void fetchSlip({ data: { token } })
      .then((res) => {
        if (alive) setSlip(res);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : "Slip unavailable. Please try again.");
      });
    return () => {
      alive = false;
    };
  }, [token, fetchSlip]);

  const heading = slip?.direction === "incoming" ? "Receiving Acknowledgement Slip" : "Dispatch Slip";

  return (
    <main className="min-h-screen bg-background px-6 py-14 text-foreground lg:px-12">
      <div className="mx-auto max-w-[900px]">
        <p className="text-xs font-bold uppercase tracking-widest text-primary">Official slip</p>
        <h1 className="mt-3 text-3xl font-black uppercase sm:text-4xl">{slip ? heading : "Receiving & Dispatch Slip"}</h1>
        <p className="mt-3 max-w-2xl text-sm text-muted-foreground">
          Official RILOYD letter receiving and dispatch record.
        </p>

        <section className="mt-8 rounded-xl border border-border bg-card p-6 text-card-foreground">
          {!token ? (
            <div role="status" className="flex gap-3 text-sm">
              <ShieldAlert className="size-5 shrink-0 text-destructive" />
              <div>
                <p className="font-semibold">Invalid or missing slip link</p>
                <p className="mt-1 text-muted-foreground">Open the full link shared by RILOYD to view and download your slip.</p>
              </div>
            </div>
          ) : error ? (
            <p role="alert" className="text-sm text-destructive">{error}</p>
          ) : slip === undefined ? (
            <p role="status" className="text-sm text-muted-foreground">Loading slip details…</p>
          ) : !slip ? (
            <div role="status" className="flex gap-3 text-sm">
              <ShieldAlert className="size-5 shrink-0 text-destructive" />
              <div>
                <p className="font-semibold">Slip not found</p>
                <p className="mt-1 text-muted-foreground">This slip link is invalid or the letter has been revoked.</p>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
                <div className="flex items-center gap-2.5">
                  <BadgeCheck className="size-5 shrink-0 text-primary" />
                  <div>
                    <p className="text-xs text-muted-foreground">Receipt number</p>
                    <p className="break-all font-bold">{slip.receipt_number || "—"}</p>
                  </div>
                </div>
                <SlipDownload slip={slip} />
              </div>

              <dl className="grid gap-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted-foreground">Subject</dt>
                  <dd className="font-medium break-words">{slip.title}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Letter number</dt>
                  <dd className="break-all">{slip.letter_number || "Not yet issued"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Reference</dt>
                  <dd className="break-all">{slip.reference_number || slip.external_reference || "—"}</dd>
                </div>
                {Object.entries(slip.data)
                  .filter(([, value]) => Boolean(value))
                  .map(([key, value]) => (
                    <div key={key}>
                      <dt className="text-xs text-muted-foreground">
                        {deliveryLabels[key as keyof typeof deliveryLabels] || key}
                      </dt>
                      <dd className="break-words">{String(value)}</dd>
                    </div>
                  ))}
                <div>
                  <dt className="text-xs text-muted-foreground">Recorded by</dt>
                  <dd>{slip.actor_name} · {new Date(slip.created_at).toLocaleString("en-IN")}</dd>
                </div>
              </dl>

              <p className="border-t border-border pt-4 text-xs text-muted-foreground">
                {slip.direction === "incoming"
                  ? "Acknowledges receipt only; does not constitute acceptance or approval of the contents."
                  : "Records dispatch/delivery status as entered; a sent record is not confirmation of recipient delivery."}
              </p>
            </div>
          )}
        </section>

        <div className="mt-6">
          <Link to="/verify" className="text-sm font-medium text-primary hover:underline">
            Verify an employee, volunteer, or letter →
          </Link>
        </div>
      </div>
    </main>
  );
}