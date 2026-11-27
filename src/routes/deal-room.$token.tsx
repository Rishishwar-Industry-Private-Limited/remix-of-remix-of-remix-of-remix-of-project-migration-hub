import { useState } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { FileText, Lock, PlayCircle, ShieldAlert, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { openDealRoom, openDealRoomFile, signDealRoomNda } from "@/lib/deal-room/deal-room.functions";
import { isValidSignature } from "@/lib/deal-room/rules";

export const Route = createFileRoute("/deal-room/$token")({
  staticData: { sitemap: false },
  head: () => ({ meta: [
    { title: "Investor Deal Room | Riloyd" },
    { name: "description", content: "Private RILOYD deal room for invited investors: sign the NDA to view the pitch deck and business details." },
    { property: "og:title", content: "Investor Deal Room | Riloyd" },
    { property: "og:description", content: "Private, NDA-protected startup deal room." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex, nofollow" },
  ] }),
  loader: async ({ params }) => (/^[a-f0-9]{48,80}$/i.test(params.token) ? openDealRoom({ data: { token: params.token } }) : null),
  errorComponent: () => <Shell><Notice title="Deal room unavailable" text="We could not open this deal room right now. Please try again in a minute." /></Shell>,
  component: DealRoomPage,
});

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto w-full max-w-3xl px-4 py-14 sm:py-20">
    <p className="eyebrow text-[10px] font-bold uppercase">Investor deal room</p>
    <div className="mt-3">{children}</div>
  </main>;
}
function Notice({ title, text }: { title: string; text: string }) {
  return <div className="flex items-start gap-3 rounded-lg border border-destructive/50 p-5 text-sm"><ShieldAlert className="shrink-0 text-destructive" size={22} /><div><p className="font-bold">{title}</p><p className="mt-1 text-muted-foreground">{text}</p></div></div>;
}

function DealRoomPage() {
  const view = Route.useLoaderData(); const { token } = Route.useParams(); const router = useRouter();
  const sign = useServerFn(signDealRoomNda); const file = useServerFn(openDealRoomFile);
  const [name, setName] = useState(""); const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(""); const [error, setError] = useState("");
  if (!view) return <Shell><Notice title="This link is not valid" text="Ask the RILOYD team for your personal deal room link." /></Shell>;
  if (view.state === "revoked" || view.state === "expired") return <Shell><Notice title={view.state === "expired" ? "This link has expired" : "This link was closed"} text="Ask the RILOYD team for a new deal room link." /></Shell>;
  const s = view.startup;
  const doSign = async () => {
    setError(""); if (!isValidSignature(name)) { setError("Type your full name to sign."); return; } if (!agree) { setError("Tick the box to accept the NDA."); return; }
    setBusy("sign"); try { await sign({ data: { token, name, agree: true } }); await router.invalidate(); } catch (e) { setError(e instanceof Error ? e.message : "The NDA could not be saved."); } finally { setBusy(""); }
  };
  const doOpen = async (kind: "deck" | "video") => {
    setError(""); const w = window.open("", "_blank");
    setBusy(kind); try { const { url } = await file({ data: { token, kind } }); if (w) w.location.href = url; else window.location.href = url; } catch (e) { w?.close(); setError(e instanceof Error ? e.message : "Could not open the file."); } finally { setBusy(""); }
  };
  return <Shell>
    <h1 className="text-3xl font-black uppercase leading-tight sm:text-4xl">{s.name}</h1>
    <p className="mt-2 text-sm text-muted-foreground">{[s.programme, s.stage, s.sector, s.location].filter(Boolean).join(" · ")} · Founder {s.founder}</p>
    <p className="mt-1 text-sm text-muted-foreground">Invited: <b className="text-foreground">{view.investorName}</b>{view.investorFirm ? ` (${view.investorFirm})` : ""} · link valid till {new Date(view.expiresAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</p>

    {view.state === "nda_required" ? <section className="mt-8 rounded-xl border border-border bg-card p-5 text-card-foreground sm:p-7">
      <h2 className="flex items-center gap-2 text-lg font-black"><Lock size={18} /> Non-Disclosure Agreement</h2>
      <p className="mt-2 text-sm text-muted-foreground">Sign once to unlock the pitch deck, pitch video and business details.</p>
      <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm leading-relaxed">{view.nda.clauses.map((c, i) => <li key={i}>{c}</li>)}</ol>
      <div className="mt-6 grid gap-4">
        <div className="grid max-w-md gap-2"><Label htmlFor="nda-name">Type your full name as signature</Label><Input id="nda-name" value={name} maxLength={120} onChange={e => setName(e.target.value)} autoComplete="name" /></div>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={agree} onChange={e => setAgree(e.target.checked)} /> I have read and agree to this NDA (version {view.nda.version}). My name, the time and my IP address will be recorded.</label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button className="w-fit rounded-full px-7 font-bold" disabled={busy === "sign"} onClick={() => void doSign()}><ShieldCheck size={16} />{busy === "sign" ? "Signing…" : "Sign NDA & open deal room"}</Button>
      </div>
    </section> : <section className="mt-8 grid gap-5">
      <p className="flex items-center gap-2 text-sm text-primary"><ShieldCheck size={16} /> NDA signed by {view.nda.signedName}{view.nda.signedAt ? ` on ${new Date(view.nda.signedAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}` : ""}.</p>
      <div className="flex flex-wrap gap-3">
        <Button disabled={!view.details?.hasDeck || busy === "deck"} onClick={() => void doOpen("deck")}><FileText size={16} />{view.details?.hasDeck ? (busy === "deck" ? "Opening…" : "Open pitch deck") : "Pitch deck not uploaded yet"}</Button>
        <Button variant="outline" disabled={!view.details?.hasVideo || busy === "video"} onClick={() => void doOpen("video")}><PlayCircle size={16} />{view.details?.hasVideo ? (busy === "video" ? "Opening…" : "Watch pitch video") : "No pitch video"}</Button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <dl className="grid gap-4 rounded-xl border border-border bg-card p-5 text-sm text-card-foreground sm:grid-cols-2">
        {([["Funding required", view.details?.fundingRequired], ["Pitch summary", view.details?.pitchSummary], ["Product / solution", view.details?.product], ["Problem", view.details?.problem], ["Target market", view.details?.targetMarket], ["Traction & financials", view.details?.traction]] as const)
          .filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-xs font-semibold uppercase text-muted-foreground">{k}</dt><dd className="mt-1 whitespace-pre-line">{v}</dd></div>)}
      </dl>
      <p className="text-xs text-muted-foreground">Every opening of the deck and video is logged and shared with the startup and RILOYD.</p>
    </section>}
  </Shell>;
}
