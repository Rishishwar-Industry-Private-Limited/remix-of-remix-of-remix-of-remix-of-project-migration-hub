import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Search, Sparkles, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { findSavedOffers } from "@/lib/letter-gard/search.functions";
export function OfferSearch({ onOpen }: { onOpen: (id: string) => void }) {
  const search = useServerFn(findSavedOffers);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [matches, setMatches] = useState<
    | {
        id: string;
        name: string;
        title: string;
        status: string;
        letter_number: string | null;
        summary: string;
      }[]
    | null
  >(null);
  return (
    <section className="space-y-3" aria-label="AI offer search">
      <form
        className="flex flex-wrap gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          setMatches(null);
          try {
            const r = await search({ data: { query } });
            if (r.error) setError(r.error);
            else setMatches(r.matches ?? []);
          } catch {
            setError("AI search is unavailable. You can still use the saved-letter list.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <Input
          aria-label="Employee name or offer letter details"
          className="min-w-0 flex-1 basis-64"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Employee name, letter number or key terms"
          minLength={2}
          maxLength={250}
        />
        <Button variant="outline" disabled={busy || query.trim().length < 2}>
          <Sparkles className="size-4" />
          {busy ? "Searching…" : "AI search"}
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {matches && !matches.length && (
        <p role="status" className="text-sm text-muted-foreground">
          <Search className="mr-2 inline size-4" />
          No matching saved offers.
        </p>
      )}
      {matches?.map((m) => (
        <article key={m.id} className="space-y-2 border-l-2 border-primary py-2 pl-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h4 className="break-words font-semibold">{m.name}</h4>
              <p className="break-words text-xs text-muted-foreground">
                {m.title} · {m.status} · {m.letter_number ?? "Not issued"}
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => onOpen(m.id)}>
              <FileText className="size-4" />
              Open letter
            </Button>
          </div>
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{m.summary}</p>
          <p className="text-xs text-muted-foreground">
            AI summary · Original letter remains authoritative
          </p>
        </article>
      ))}
    </section>
  );
}
