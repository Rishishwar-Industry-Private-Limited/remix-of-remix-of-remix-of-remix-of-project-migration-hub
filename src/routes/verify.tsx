import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PublicLetterVerify, VolunteerTokenVerify } from "@/components/letter-gard/public-verify";
import { EmployeeVerify } from "@/components/employee-verify";
import { VolunteerVerify } from "@/components/volunteer-verify";
import { Label } from "@/components/ui/label";
import { verificationKind, verificationKinds, type VerificationKind } from "@/lib/people/verification";

export const Route = createFileRoute("/verify")({
  staticData: { sitemap: true },
  validateSearch: (s: Record<string, unknown>): { kind?: string; id?: string; token?: string; letter?: string; reference?: string; date?: string } => ({
    kind: typeof s['kind'] === 'string' ? s['kind'] : 'employee',
    id: typeof s['id'] === 'string' ? s['id'].slice(0, 40) : '',
    token: typeof s['token'] === 'string' && /^[a-f0-9]{24,64}$/i.test(s['token']) ? s['token'] : '',
    letter: typeof s['letter'] === 'string' ? s['letter'].slice(0, 100) : '',
    reference: typeof s['reference'] === 'string' ? s['reference'].slice(0, 100) : '',
    date: typeof s['date'] === 'string' ? s['date'].slice(0, 20) : '',
  }),
  head: () => ({ meta: [{ title: "Verify People & Letters | RILOYD" }, { name: "description", content: "Verify RILOYD employees, volunteers and issued letters without signing in." }, { property: "og:title", content: "Verify People & Letters | RILOYD" }, { property: "og:description", content: "Official checks for RILOYD people and issued letters." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }], links: [{ rel: "canonical", href: "/verify" }] }),
  component: VerifyPage,
});

function VerifyPage() {
  const search = Route.useSearch();
  const [kind, setKind] = useState<VerificationKind>(() => verificationKind(search.kind, typeof window === 'undefined' ? '' : window.location.hash));
  const selectKind = (value: VerificationKind) => {
    setKind(value);
    window.history.replaceState(null, '', `/verify?kind=${value}`);
  };
  return <main className="min-h-screen bg-background px-6 py-14 text-foreground lg:px-12">
    <div className="mx-auto max-w-[1100px]">
      <p className="text-xs font-bold uppercase tracking-widest text-primary">Official verification</p>
      <h1 className="mt-3 text-4xl font-black uppercase">Verify</h1>
      <p className="mt-3 max-w-2xl text-soft">Official RILOYD identity and issued-letter checks.</p>
      {search.token && <VolunteerTokenVerify token={search.token} />}
      <div className="mt-8 max-w-md rounded-xl border border-border bg-card p-4">
        <Label htmlFor="verification-kind">What do you want to verify?</Label>
        <select id="verification-kind" className="mt-2 h-11 w-full rounded-md border border-input bg-background px-3 text-sm font-medium" value={kind} onChange={e => selectKind(e.target.value as VerificationKind)}>
          {verificationKinds.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
        </select>
      </div>
      <div className="mt-6" key={kind}>
        {kind === 'employee' && <EmployeeVerify initialId={search.kind === 'employee' ? search.id ?? '' : ''} />}
        {kind === 'volunteer' && <VolunteerVerify initialId={search.kind === 'volunteer' ? search.id ?? '' : ''} />}
        {kind === 'letter' && <div className="rounded-xl border border-border bg-card px-5 text-card-foreground sm:px-7"><PublicLetterVerify initialLetter={search.letter ?? ''} initialReference={search.reference ?? ''} initialDate={search.date ?? ''} /></div>}
      </div>
    </div>
  </main>;
}
