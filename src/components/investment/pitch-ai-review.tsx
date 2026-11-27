import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { AlertTriangle, CheckCircle2, LoaderCircle, ShieldAlert, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Pill } from '@/components/work/common';
import { reviewPitchDeck } from '@/lib/investment/pitch-ai.functions';
import { PITCH_DIMENSION_LABELS, aiVerdictMeta, bandMeta, type PitchAiReview } from '@/lib/investment/pitch-ai';

export type PitchAiTarget =
  | { source: 'slides'; startupName?: string; stage?: string; industry?: string; slides: Record<string, string | undefined> }
  | { source: 'funding'; fundingId: string }
  | { source: 'investment_doc'; documentId: string }
  | { source: 'application_deck'; applicationId: string };

function ScoreBar({ value, max }: { value: number; max: number }) {
  const pct = Math.max(0, Math.min(100, Math.round((value / max) * 100)));
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
      <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Reusable AI pitch-deck scoring + AI-generated writing detection button & dialog. */
export function PitchAiReviewButton({
  target,
  title = 'Pitch deck AI score & detection',
  label = 'AI Score & Detect',
  variant = 'outline',
  size = 'sm',
}: {
  target: PitchAiTarget;
  title?: string;
  label?: string;
  variant?: 'default' | 'outline' | 'ghost';
  size?: 'default' | 'sm';
}) {
  const call = useServerFn(reviewPitchDeck);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [data, setData] = useState<PitchAiReview | null>(null);

  const run = async () => {
    setOpen(true);
    setBusy(true);
    setErr('');
    try {
      const payload = target.source === 'slides'
        ? {
            source: 'slides' as const,
            ...(target.startupName ? { startupName: target.startupName } : {}),
            ...(target.stage ? { stage: target.stage } : {}),
            ...(target.industry ? { industry: target.industry } : {}),
            slides: Object.fromEntries(Object.entries(target.slides).map(([k, v]) => [k, v ?? ''])),
          }
        : target;
      const res = await call({ data: payload });
      if ('error' in res) setErr(res.error);
      else setData(res.result);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'AI pitch review failed.');
    } finally {
      setBusy(false);
    }
  };

  const band = data ? bandMeta(data.readinessBand) : null;
  const verdict = data ? aiVerdictMeta(data.aiDetection.verdict) : null;

  return (
    <>
      <Button type="button" size={size} variant={variant} disabled={busy} onClick={() => void run()}>
        {busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
        {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          {busy && (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" />
              Scoring pitch deck and checking AI-writing signals…
            </div>
          )}
          {!busy && err && <p role="alert" className="text-sm text-destructive">{err}</p>}
          {!busy && data && band && verdict && (
            <div className="grid gap-4 text-sm">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">Overall pitch score</p>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="text-2xl font-bold">{data.overallScore} / 100</span>
                    <Pill tone={band.tone}>{band.label}</Pill>
                  </div>
                  <div className="mt-2"><ScoreBar value={data.overallScore} max={100} /></div>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">AI-generated content signal</p>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="text-2xl font-bold">{data.aiDetection.aiLikelihoodPct}%</span>
                    <Pill tone={verdict.tone}>{verdict.label}</Pill>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">Confidence: <span className="capitalize">{data.aiDetection.confidence}</span></p>
                </div>
              </div>

              <p className="leading-relaxed text-muted-foreground">{data.summary}</p>

              <div className="rounded-lg border border-border p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Score breakdown</p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {PITCH_DIMENSION_LABELS.map(({ key, label: dimLabel }) => (
                    <div key={key} className="grid gap-1">
                      <div className="flex justify-between text-xs">
                        <span>{dimLabel}</span>
                        <span className="font-semibold">{data.dimensions[key]} / 10</span>
                      </div>
                      <ScoreBar value={data.dimensions[key]} max={10} />
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-border p-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <ShieldAlert className="size-3.5" /> AI-writing detection signals
                </div>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
                  {data.aiDetection.signals.map((s, i) => <li key={i}>{s}</li>)}
                </ul>
                <p className="mt-2 text-xs text-muted-foreground"><strong>Verification note:</strong> {data.aiDetection.authenticityAdvice}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">AI detection is a writing-pattern estimate, not proof. Verify traction, numbers and founder knowledge directly.</p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {data.strengths.length > 0 && (
                  <div className="rounded-lg border border-border p-3">
                    <p className="flex items-center gap-1.5 text-xs font-semibold"><CheckCircle2 className="size-3.5 text-primary" /> Strengths</p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs">{data.strengths.map((s, i) => <li key={i}>{s}</li>)}</ul>
                  </div>
                )}
                {data.gaps.length > 0 && (
                  <div className="rounded-lg border border-border p-3">
                    <p className="flex items-center gap-1.5 text-xs font-semibold"><AlertTriangle className="size-3.5 text-destructive" /> Gaps to fix</p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs">{data.gaps.map((g, i) => <li key={i}>{g}</li>)}</ul>
                  </div>
                )}
              </div>

              {data.improvements.length > 0 && (
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs font-semibold">Recommended improvements</p>
                  <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-xs">{data.improvements.map((m, i) => <li key={i}>{m}</li>)}</ol>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => void run()}>Re-run review</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}