import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { LoaderCircle, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ExamPanel } from "@/components/exam/exam-panel";
import { getCandidateExamDashboard, type CandidateExamState } from "@/lib/exam/exam.functions";
import type { ExamMode } from "@/lib/exam/rules";

export const Route = createFileRoute("/exam")({
  staticData: { sitemap: false },
  validateSearch: (s: Record<string, unknown>): { token?: string; mode?: ExamMode } => ({
    ...(typeof s["token"] === "string" && s["token"].trim() ? { token: s["token"].trim() } : {}),
    mode: s["mode"] === "final" ? "final" : "mock",
  }),
  head: () => ({
    meta: [
      { title: "Online Examination Portal | RILOYD Education Support" },
      { name: "description", content: "Proctored Mock Exam and Final Exam portal for verified RILOYD Education Support applicants." },
      { property: "og:title", content: "Online Examination Portal | RILOYD" },
      { property: "og:description", content: "Take your Mock Exam or Final Exam with live camera and microphone proctoring." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ExamPage,
});

function ExamPage() {
  const { token, mode = "mock" } = Route.useSearch();
  const loadState = useServerFn(getCandidateExamDashboard);
  const [loading, setLoading] = useState(Boolean(token));
  const [error, setError] = useState("");
  const [candidate, setCandidate] = useState<CandidateExamState | null>(null);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    void loadState({ data: { token } }).then((res) => {
      setLoading(false);
      if (res.error || !res.state) setError(res.error ?? "Session expired.");
      else setCandidate(res.state);
    }).catch(() => { setLoading(false); setError("Exam access could not be checked. Please retry."); });
  }, [token, loadState]);

  if (!token) {
    return (
      <main className="grid min-h-screen place-items-center bg-background px-4 py-12 text-foreground">
        <div className="max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 text-center">
          <ShieldAlert className="mx-auto size-10 text-primary" />
          <h1 className="text-xl font-black uppercase">Applicant Login Required</h1>
          <p className="text-sm text-muted-foreground">Mock Exam aur Final Exam dene ke liye pehle My Application par apna reference number aur mobile number daal kar login karein.</p>
          <Button asChild className="w-full rounded-full font-bold"><Link to="/my-application">Open My Application</Link></Button>
        </div>
      </main>
    );
  }

  if (loading) {
    return <main className="grid min-h-screen place-items-center bg-background"><LoaderCircle className="size-8 animate-spin text-primary" /></main>;
  }

  if (error || !candidate) {
    return (
      <main className="grid min-h-screen place-items-center bg-background px-4 py-12">
        <div className="max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 text-center">
          <p className="text-sm font-semibold text-destructive">{error || "Unable to open exam session."}</p>
          <Button asChild><Link to="/my-application">Back to My Application</Link></Button>
        </div>
      </main>
    );
  }

  if (!candidate.paymentVerified) {
    return (
      <main className="grid min-h-screen place-items-center bg-background px-4 py-12">
        <div className="max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 text-center">
          <ShieldAlert className="mx-auto size-10 text-destructive" />
          <h1 className="text-xl font-black uppercase">Payment Verification Required</h1>
          <p className="text-sm text-muted-foreground">Ye exam sirf unhi Education Support applicants ke liye khulta hai jinka fee payment verified ho chuka hai.</p>
          <Button asChild><Link to="/my-application">Back to My Application</Link></Button>
        </div>
      </main>
    );
  }

  const alreadyDone = mode === "mock" ? candidate.mockResult : candidate.finalResult;
  if (alreadyDone) {
    return (
      <main className="grid min-h-screen place-items-center bg-background px-4 py-12">
        <div className="max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 text-center">
          <h1 className="text-xl font-black uppercase">{mode === "mock" ? "Mock Exam" : "Final Exam"} Already Completed</h1>
          <p className="text-sm text-muted-foreground">Score: <strong>{alreadyDone.score}</strong> · Correct: {alreadyDone.correct_answers} · Wrong: {alreadyDone.wrong_answers}</p>
          <Button asChild><Link to="/my-application">View Full Result in My Application</Link></Button>
        </div>
      </main>
    );
  }

  return <ExamPanel token={token} mode={mode} candidate={candidate} />;
}