import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck, ExternalLink, FileText } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { areaCls, Empty, ErrorNote, Field, inputCls, Loading, Panel, Pill, Table, Td } from "@/components/work/common";
import { getPitchDeckUrl } from "@/lib/ventures/pitch.functions";
import { PitchAiReviewButton } from "@/components/investment/pitch-ai-review";
import { DealRoomLinks } from "./deal-room-links";
import { isValidScore, PITCH_MAX, PITCH_PASS_MARK, pitchCriteria, pitchRounds, pitchStatus, roundOpen, roundResult, scoreTotal, type PitchRound, type PitchScore } from "@/lib/ventures/pitch";

type App = { id: string; application_code: string; category: string; full_name: string; startup_name: string; stage: string; sector: string; funding_required: string; pitch_summary: string; video_link: string; has_deck: boolean; payment_verified: boolean; status: string; created_at: string };
type Score = PitchScore & { id: string; application_id: string; private_note: string };

const resultPill = (r: ReturnType<typeof roundResult>) => r.result === "pending" ? <span className="text-xs text-muted-foreground">—</span>
  : <span className="text-xs"><Pill tone={r.result === "pass" ? "success" : "danger"}>{r.result === "pass" ? "Pass" : "Fail"}</Pill> <span className="text-muted-foreground">{r.average}/{PITCH_MAX} · {r.count}</span></span>;

/** Jury scorecards for Funding Programme and Prototype Funding applicants: Round 1 → Round 2 → Investor round, automatic pass/fail. */
export function PitchScorecards({ uid }: { uid: string }) {
  const [filter, setFilter] = useState<"all" | "funding" | "prototype">("all");
  const [open, setOpen] = useState<string | null>(null);
  const apps = useQuery({ queryKey: ["pitch-apps"], queryFn: async () => { const { data, error } = await supabase.rpc("pitch_applications"); if (error) throw error; return (data ?? []) as App[]; } });
  const scores = useQuery({ queryKey: ["pitch-scores"], queryFn: async () => { const { data, error } = await supabase.from("pitch_scorecards").select("id, application_id, round, juror_id, problem, market, innovation, team, feedback, private_note"); if (error) throw error; return (data ?? []) as Score[]; } });
  if (apps.isPending || scores.isPending) return <Loading />;
  if (apps.error) return <ErrorNote error={apps.error} />;
  const S = scores.data ?? [];
  const list = (apps.data ?? []).filter(a => filter === "all" || a.category === filter);
  const cur = list.find(a => a.id === open);
  const forApp = (id: string) => S.filter(s => s.application_id === id);
  return <div className="grid gap-5">
    <Panel title="Pitch scorecards" actions={<select aria-label="Programme" className={`${inputCls} w-52`} value={filter} onChange={e => setFilter(e.target.value as typeof filter)}><option value="all">All programmes</option><option value="funding">Funding Programme</option><option value="prototype">Prototype Funding</option></select>}>
      <p className="mb-3 text-xs text-muted-foreground">Each juror scores Problem, Market size, Innovation and Team out of 10. A round is passed automatically when the jurors' average is {PITCH_PASS_MARK}/{PITCH_MAX} or more; Round 2 opens only after Round 1 is passed and the Investor round after Round 2. Feedback you write is shown to the applicant on the Track Application page.</p>
      {!list.length ? <Empty>No Funding Programme or Prototype applications yet.</Empty> :
        <Table exportName="pitch-scorecards" head={["Startup / idea", "Programme", "Payment", ...pitchRounds.map(r => r.label), "Status", ""]}>
          {list.map(a => { const sc = forApp(a.id); return <tr key={a.id} className={`border-b border-border ${open === a.id ? "bg-muted/40" : ""}`}>
            <Td className="font-medium">{a.startup_name || "—"}<div className="text-xs text-muted-foreground">{a.full_name} · {a.application_code}</div></Td>
            <Td className="text-xs">{a.category === "funding" ? "Funding Programme" : "Prototype Funding"}<div className="text-muted-foreground">{[a.stage, a.sector].filter(Boolean).join(" · ")}</div></Td>
            <Td>{a.payment_verified ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--dash-success)]"><BadgeCheck className="size-4" />Verified</span> : <Pill tone="warning">Not verified</Pill>}</Td>
            {pitchRounds.map(r => <Td key={r.key}>{resultPill(roundResult(sc, r.key))}</Td>)}
            <Td className="text-xs">{pitchStatus(sc).label}</Td>
            <Td><Button size="sm" variant="outline" onClick={() => setOpen(open === a.id ? null : a.id)}>{open === a.id ? "Close" : "Open"}</Button></Td>
          </tr>; })}
        </Table>}
    </Panel>
    {cur && <AppDetail key={cur.id} app={cur} scores={forApp(cur.id)} uid={uid} />}
  </div>;
}

function AppDetail({ app, scores, uid }: { app: App; scores: Score[]; uid: string }) {
  const deck = useServerFn(getPitchDeckUrl);
  const openDeck = useMutation({ mutationFn: () => deck({ data: { applicationId: app.id } }), onSuccess: r => window.open(r.url, "_blank", "noopener") });
  return <Panel title={`${app.startup_name || app.full_name} · ${app.application_code}`}>
    <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
      <div className="grid content-start gap-3 text-sm">
        <p><b>Funding required:</b> {app.funding_required || "—"}</p>
        <div><b>Problem &amp; solution</b><p className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">{app.pitch_summary || "—"}</p></div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={!app.has_deck || openDeck.isPending} onClick={() => openDeck.mutate()}><FileText className="size-4" />{app.has_deck ? (openDeck.isPending ? "Opening…" : "Open pitch deck") : "No pitch deck"}</Button>
          <PitchAiReviewButton target={{ source: "application_deck", applicationId: app.id }} title={`${app.startup_name || app.full_name} — AI pitch score & detection`} />
          {app.video_link ? <Button size="sm" variant="outline" asChild><a href={app.video_link} target="_blank" rel="noreferrer noopener"><ExternalLink className="size-4" />Pitch video</a></Button> : <Pill>No video link</Pill>}
        </div>
        <ErrorNote error={openDeck.error} />
        {pitchRounds.map(r => { const res = roundResult(scores, r.key); const list = scores.filter(s => s.round === r.key); if (!list.length) return null; return <div key={r.key} className="rounded-md border border-border p-3">
          <p className="text-sm font-semibold">{r.label} {resultPill(res)}</p>
          <ul className="mt-2 grid gap-1 text-xs">{list.map(s => <li key={s.id}>{s.juror_id === uid ? "You" : "Juror"}: {pitchCriteria.map(c => `${c.label} ${s[c.key]}`).join(" · ")} = <b>{scoreTotal(s)}</b>{s.feedback && <span className="text-muted-foreground"> — “{s.feedback}”</span>}</li>)}</ul>
        </div>; })}
      </div>
      <MyScorecard app={app} scores={scores} uid={uid} />
    </div>
    <DealRoomLinks applicationId={app.id} />
  </Panel>;
}

function MyScorecard({ app, scores, uid }: { app: App; scores: Score[]; uid: string }) {
  const openRounds = pitchRounds.filter(r => roundOpen(scores, r.key));
  const [round, setRound] = useState<PitchRound>(openRounds[openRounds.length - 1]?.key ?? "round_1");
  const mine = scores.find(s => s.round === round && s.juror_id === uid);
  const [f, setF] = useState({ problem: mine?.problem ?? 5, market: mine?.market ?? 5, innovation: mine?.innovation ?? 5, team: mine?.team ?? 5, feedback: mine?.feedback ?? "", private_note: mine?.private_note ?? "" });
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: async () => {
      if (!pitchCriteria.every(c => isValidScore(f[c.key]))) throw new Error("Give each score a whole number from 1 to 10.");
      const { error } = await supabase.from("pitch_scorecards").upsert({ application_id: app.id, round, juror_id: uid, ...f }, { onConflict: "application_id,round,juror_id" });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Scorecard saved."); void qc.invalidateQueries({ queryKey: ["pitch-scores"] }); },
  });
  const pick = (r: PitchRound) => { setRound(r); const m = scores.find(s => s.round === r && s.juror_id === uid); setF({ problem: m?.problem ?? 5, market: m?.market ?? 5, innovation: m?.innovation ?? 5, team: m?.team ?? 5, feedback: m?.feedback ?? "", private_note: m?.private_note ?? "" }); };
  const total = scoreTotal(f);
  return <div className="rounded-md border border-border p-4">
    <p className="mb-3 text-sm font-semibold">My scorecard</p>
    <div className="grid gap-3">
      <Field label="Round"><select className={inputCls} value={round} onChange={e => pick(e.target.value as PitchRound)}>{pitchRounds.map(r => <option key={r.key} value={r.key} disabled={!roundOpen(scores, r.key)}>{r.label}{roundOpen(scores, r.key) ? "" : " (opens after the previous round is passed)"}</option>)}</select></Field>
      <div className="grid grid-cols-2 gap-3">{pitchCriteria.map(c => <Field key={c.key} label={`${c.label} (1–10)`}><input type="number" min={1} max={10} step={1} className={inputCls} value={f[c.key]} onChange={e => setF({ ...f, [c.key]: Number(e.target.value) })} /></Field>)}</div>
      <p className="text-sm">Total <b>{total}/{PITCH_MAX}</b> · {total >= PITCH_PASS_MARK ? <Pill tone="success">Pass mark reached</Pill> : <Pill tone="warning">Below pass mark {PITCH_PASS_MARK}</Pill>}</p>
      <Field label="Feedback for the applicant" hint="Shown on the Track Application page."><textarea className={areaCls} maxLength={2000} value={f.feedback} onChange={e => setF({ ...f, feedback: e.target.value })} /></Field>
      <Field label="Private note (jury only)"><textarea className={areaCls} maxLength={2000} value={f.private_note} onChange={e => setF({ ...f, private_note: e.target.value })} /></Field>
      <ErrorNote error={save.error} />
      <Button className="justify-self-start" disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : mine ? "Update scorecard" : "Save scorecard"}</Button>
    </div>
  </div>;
}
