import { useEffect, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck, Download, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { verifyPublicAffiliation, verifyPublicLetter } from "@/lib/letter-gard/verify.functions";
import { peopleGroups, type PersonGroup } from "@/lib/people-config";
import { verifyVolunteerCard, type VolunteerCardCheck } from "@/lib/volunteers/card.functions";
export function PublicLetterVerify({
  initialLetter = "",
  initialReference = "",
  initialDate = "",
}: {
  initialLetter?: string;
  initialReference?: string;
  initialDate?: string;
} = {}) {
  const verify = useServerFn(verifyPublicLetter);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<
    Awaited<ReturnType<typeof verifyPublicLetter>> | undefined
  >();
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState(false);
  useEffect(() => {
    if (!initialLetter || !initialReference || !initialDate) return;
    let alive = true;
    setBusy(true);
    setError("");
    setResult(undefined);
    void verify({ data: { letter: initialLetter, reference: initialReference, date: initialDate } })
      .then((res) => { if (alive) setResult(res); })
      .catch((e) => { if (alive) setError(e instanceof Error ? e.message : "Verification unavailable"); })
      .finally(() => { if (alive) setBusy(false); });
    return () => { alive = false; };
  }, [initialLetter, initialReference, initialDate, verify]);
  const download = async () => { if (!result?.document) return; setDownloading(true); try { const { savedLetterPdf, downloadLetterBlob } = await import("@/lib/letter-gard/pdf-browser"); downloadLetterBlob(await savedLetterPdf(JSON.parse(result.document) as import("@/lib/letter-gard/rules").LetterRecord), result.letter_number); } catch { setError("PDF could not be prepared. Please try again."); } finally { setDownloading(false); } };
  return (
    <section id="letters" className="scroll-mt-24 border-t border-border py-8">
      <h2 className="text-xl font-bold">Verify a letter</h2>
      <form
        className="mt-5 grid gap-4 sm:grid-cols-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setBusy(true);
          setResult(undefined);
          setError("");
          try {
            setResult(
              await verify({
                data: {
                  letter: String(f.get("letter")),
                  reference: String(f.get("reference")),
                  date: String(f.get("date")),
                },
              }),
            );
          } catch (e) {
            setError(e instanceof Error ? e.message : "Verification unavailable");
          } finally {
            setBusy(false);
          }
        }}
      >
        {(
          [
            ["letter", "Letter number", "text", initialLetter],
            ["reference", "Reference number", "text", initialReference],
            ["date", "Issue date", "date", initialDate],
          ] as const
        ).map(([n, label, type, initial]) => (
          <div key={n} className="grid gap-1.5">
            <Label htmlFor={`pv-${n}`}>{label}</Label>
            <Input id={`pv-${n}`} name={n} type={type} defaultValue={initial} required maxLength={100} />
          </div>
        ))}
        <Button className="justify-self-start" disabled={busy}>
          <BadgeCheck className="size-4" />
          {busy ? "Checking…" : "Verify"}
        </Button>
      </form>
      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      )}
      {result === null && <Verdict valid={false}>No matching issued letter found.</Verdict>}
      {result && (
        <Verdict valid={result.status === "approved" && !result.expired}>
          {result.status === "revoked"
            ? "Revoked — this letter is no longer valid."
            : result.expired
              ? "Expired — this letter is no longer valid."
              : "Verified — issued by RILOYD."}
          <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
            <div>
              <dt>Letter number</dt>
              <dd>{result.letter_number}</dd>
            </div>
            <div>
              <dt>Reference</dt>
              <dd>{result.reference_number}</dd>
            </div>
            <div>
              <dt>Type</dt>
              <dd>
                {result.letter_type} · {result.category}
              </dd>
            </div>
            <div>
              <dt>Issued</dt>
              <dd>{result.issue_date}</dd>
            </div>
          </dl>
          {result.document && !result.expired && <Button type="button" variant="outline" size="sm" className="mt-4" disabled={downloading} onClick={() => void download()}><Download className="size-4" />{downloading ? "Preparing PDF…" : "Download letter PDF"}</Button>}
        </Verdict>
      )}
    </section>
  );
}
export function AffiliationVerify({
  initialGroup = "investors",
  initialName = "",
}: {
  initialGroup?: PersonGroup;
  initialName?: string;
}) {
  const verify = useServerFn(verifyPublicAffiliation);
  const [group, setGroup] = useState<PersonGroup>(initialGroup);
  const [name, setName] = useState(initialName);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<
    Awaited<ReturnType<typeof verifyPublicAffiliation>> | undefined
  >();
  const [error, setError] = useState("");
  return (
    <section id="affiliation" className="scroll-mt-24 border-t border-border py-8">
      <h2 className="text-xl font-bold">Verify an association</h2>
      <form
        className="mt-5 grid gap-4 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          setResult(undefined);
          try {
            setResult(await verify({ data: { group, name } }));
          } catch (e) {
            setError(e instanceof Error ? e.message : "Verification unavailable");
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="grid gap-1.5">
          <Label htmlFor="pv-group">Category</Label>
          <select
            id="pv-group"
            value={group}
            onChange={(e) => {
              setGroup(e.target.value as PersonGroup);
              setResult(undefined);
            }}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          >
            {Object.entries(peopleGroups).map(([k, v]) => (
              <option key={k} value={k}>
                {v.singular}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="pv-name">Full name / registered organisation name</Label>
          <Input
            id="pv-name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setResult(undefined);
            }}
            required
            minLength={2}
            maxLength={160}
          />
        </div>
        <Button className="justify-self-start" disabled={busy}>
          <BadgeCheck className="size-4" />
          {busy ? "Checking…" : "Verify"}
        </Button>
      </form>
      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      )}
      {result === null && <Verdict valid={false}>No matching association found.</Verdict>}
      {result && (
        <Verdict valid>
          {result.name} — listed with RILOYD as{" "}
          {peopleGroups[result.group as PersonGroup]?.singular ?? result.group}.
        </Verdict>
      )}
    </section>
  );
}
export function VolunteerTokenVerify({ token }: { token: string }) {
  const verify = useServerFn(verifyVolunteerCard);
  const [result, setResult] = useState<VolunteerCardCheck | null | undefined>();
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    void verify({ data: { token } })
      .then((r) => {
        if (alive) setResult(r);
      })
      .catch(() => {
        if (alive) setError("Verification unavailable. Please try again.");
      });
    return () => {
      alive = false;
    };
  }, [token, verify]);
  return (
    <section className="border-b border-border py-6">
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : result === undefined ? (
        <p role="status">Checking volunteer letter…</p>
      ) : !result ? (
        <Verdict valid={false}>No matching volunteer letter.</Verdict>
      ) : (
        <Verdict valid={result.verdict === "valid"}>
          {result.verdict === "valid"
            ? "Verified — active RILOYD volunteer"
            : "Not active — letter no longer valid"}
          <div className="mt-4 flex items-start gap-4">
            {result.photoUrl && (
              <img src={result.photoUrl} alt={result.fullName} className="h-24 w-20 object-cover" />
            )}
            <dl className="space-y-1 text-sm">
              <div>
                <dt className="text-xs">Name</dt>
                <dd className="font-bold">{result.fullName}</dd>
              </div>
              <div>
                <dt className="text-xs">Volunteer ID</dt>
                <dd>{result.volunteerCode}</dd>
              </div>
              <div>
                <dt className="text-xs">Location</dt>
                <dd>{result.place}</dd>
              </div>
              <div>
                <dt className="text-xs">KYC status</dt>
                <dd>{result.kycVerified ? "Verified by RILOYD" : "Not yet verified"}</dd>
              </div>
            </dl>
          </div>
        </Verdict>
      )}
    </section>
  );
}
function Verdict({ valid, children }: { valid: boolean; children: ReactNode }) {
  return (
    <div
      role="status"
      className={`mt-4 flex gap-3 rounded-lg border p-4 text-sm ${valid ? "border-primary/40" : "border-destructive/50"}`}
    >
      {valid ? (
        <BadgeCheck className="size-5 shrink-0 text-primary" />
      ) : (
        <ShieldAlert className="size-5 shrink-0 text-destructive" />
      )}
      <div className="min-w-0 break-words">{children}</div>
    </div>
  );
}
