import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Camera, CheckCircle2, Clock, Keyboard, LoaderCircle, Mic, Palette, ShieldAlert, ShieldCheck, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useExamProctoring, type ProctorEvent } from "@/hooks/use-exam-proctoring";
import { hasLiveExamDevices } from "@/lib/exam/device-check";
import {
  EXAM_RULES, EXAM_THEMES, examKeyAction, examPhase, keyViolationOutcome, moveHighlight,
  paperBlueprint, remainingSeconds,
  type ExamMode, type ExamTheme,
} from "@/lib/exam/rules";
import {
  loadExamPaper, submitExamAttempt, uploadProctoringEvidence, recordExamSignal, saveExamProgress,
  type CandidateExamState, type PublicExamQuestion, type SavedExamSummary,
} from "@/lib/exam/exam.functions";

type Step = "instructions" | "preflight" | "ready" | "active" | "result";

type ProofAlert = {
  title: string;
  message: string;
  autoSubmitted: boolean;
  photoDataUrl?: string;
  audioDataUrl?: string;
};

const THEME_CLASSES: Record<ExamTheme, string> = {
  riloyd: "bg-background text-foreground",
  dark: "exam-theme-dark bg-background text-foreground",
  paper: "exam-theme-paper bg-background text-foreground",
  contrast: "exam-theme-contrast bg-background text-foreground",
};

const CARD_CLASSES: Record<ExamTheme, string> = {
  riloyd: "border-border bg-card text-card-foreground",
  dark: "border-border bg-card text-card-foreground",
  paper: "border-border bg-card text-card-foreground",
  contrast: "border-border bg-card text-card-foreground",
};

function fmtTime(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function LiveCameraPreview({ stream, compact = false }: { stream: MediaStream | null; compact?: boolean }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream;
    if (stream) void el.play().catch(() => {});
  }, [stream]);

  return (
    <div className={`relative overflow-hidden rounded-xl border border-border bg-foreground ${compact ? "aspect-video w-full" : "mx-auto aspect-video w-full max-w-md"}`}>
      <video ref={ref} muted playsInline autoPlay className="h-full w-full -scale-x-100 object-cover" />
      {/* Face positioning guide frame */}
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <div className="h-[68%] w-[44%] rounded-[50%] border-2 border-dashed border-emerald-400/90 exam-face-guide" />
        <span className="mt-1.5 rounded-full bg-foreground/75 px-2.5 py-0.5 text-[10px] font-semibold text-background">
          Keep your face centered inside frame · अकेले बैठें
        </span>
      </div>
    </div>
  );
}

export function ExamPanel({ token, mode, candidate }: { token: string; mode: ExamMode; candidate: CandidateExamState }) {
  const progressFn = useServerFn(saveExamProgress);
  const signalFn = useServerFn(recordExamSignal);
  const loadPaperFn = useServerFn(loadExamPaper);
  const submitFn = useServerFn(submitExamAttempt);
  const uploadEvidenceFn = useServerFn(uploadProctoringEvidence);

  const [step, setStep] = useState<Step>("instructions");
  const [theme, setTheme] = useState<ExamTheme>("riloyd");
  const [lang, setLang] = useState<"en" | "hi">("en");
  const [agreed, setAgreed] = useState(false);

  const [questions, setQuestions] = useState<PublicExamQuestion[]>([]);
  const [loadingPaper, setLoadingPaper] = useState(false);
  const [paperError, setPaperError] = useState("");

  const [currentIdx, setCurrentIdx] = useState(0);
  const [highlight, setHighlight] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [startedAt, setStartedAt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<SavedExamSummary | null>(null);

  const [keyWarnings, setKeyWarnings] = useState(0);
  const [faceWarnings, setFaceWarnings] = useState(0);
  const [soundWarnings, setSoundWarnings] = useState(0);
  const [proofAlert, setProofAlert] = useState<ProofAlert | null>(null);

  const sessionIdRef = useRef("");
  const pendingProofs = useRef<Promise<unknown>[]>([]);
  const signalBusy = useRef(false);
  const failedSubmission = useRef<{ auto: boolean; reason: string } | null>(null);
  const evidenceLogRef = useRef<{ kind: "photo" | "faces" | "sound" | "mic-sample" | "key"; path?: string; note: string; at: string }[]>([]);
  const submittedRef = useRef(false);
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const questionsRef = useRef(questions);
  questionsRef.current = questions;

  const finishExam = useCallback(
    async (autoSubmitted: boolean, reason: string, alertOverride?: ProofAlert) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      setSubmitting(true);
      if (alertOverride) setProofAlert(alertOverride);
      failedSubmission.current = { auto: autoSubmitted, reason };
      await Promise.allSettled(pendingProofs.current);
      try {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      const elapsed = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
      const ansList = Object.entries(answersRef.current).map(([questionId, selectedOption]) => ({ questionId, selectedOption }));
      const res = await submitFn({
        data: {
          token,
          attemptId: sessionIdRef.current,
          mode,
          questionIds: questionsRef.current.map((q) => q.id),
          answers: ansList,
          primaryLanguage: lang,
          secondaryLanguage: lang === "en" ? "hi" : "en",
          elapsedSeconds: elapsed,
          autoSubmitted,
          submissionReason: reason,
          penaltyMarks: 0,
          evidence: evidenceLogRef.current,
        },
      });
      setSubmitting(false);
      if (res.result) {
        if (res.result.auto_submitted) {
          window.__lovableEvents?.track?.("project.exam_auto_submitted", {
            mode,
            cause: /camera|face/i.test(res.result.submission_reason) ? "camera" : /sound|voice|microphone/i.test(res.result.submission_reason) ? "audio" : /key/i.test(res.result.submission_reason) ? "keyboard" : /time/i.test(res.result.submission_reason) ? "timeout" : /tab|hidden/i.test(res.result.submission_reason) ? "tab" : /fullscreen/i.test(res.result.submission_reason) ? "fullscreen" : "other",
            elapsed_seconds: res.result.elapsed_seconds,
          });
        }
        setResult(res.result);
        setStep("result");
      } else {
        submittedRef.current = false;
        setPaperError(res.error ?? "Could not save exam result. Retry submission below.");
      }
      } catch {
        setSubmitting(false); submittedRef.current = false;
        setPaperError("Connection interrupted. Retry saving your result below.");
      }
    },
    [lang, mode, startedAt, submitFn, token],
  );

  const handleProctorViolation = useCallback(
    async (ev: ProctorEvent) => {
      if (submittedRef.current || step !== "active" || signalBusy.current) return;
      signalBusy.current = true;
      let recorded;
      try {
        recorded = await signalFn({ data: { token, sessionId: sessionIdRef.current, eventId: crypto.randomUUID(), kind: ev.reason, note: ev.reason === "faces" ? "Camera face interruption" : ev.reason === "sound" ? "Microphone sound interruption" : "Camera or microphone monitoring stopped" } });
        setDeadline(new Date(recorded.deadline).getTime());
        setFaceWarnings(recorded.faceWarnings); setSoundWarnings(recorded.soundWarnings);
        if (recorded.action !== "ignore") window.__lovableEvents?.track?.("project.exam_proctor_signal", {
          mode, source: ev.reason === "faces" ? "camera" : ev.reason === "sound" ? "audio" : "device",
          action: recorded.action, face_warnings: recorded.faceWarnings, audio_warnings: recorded.soundWarnings,
          key_warnings: recorded.keyWarnings, penalty_seconds: recorded.penaltySeconds,
        });
      } catch { setPaperError("Warning could not sync. Please keep this page open."); signalBusy.current = false; return; }
      signalBusy.current = false;
      if (ev.reason === "device") {
        void finishExam(true, "Camera or microphone monitoring stopped.", {
          title: "Exam Auto-Submitted",
          message: "Camera or microphone stream was interrupted. Your exam has been submitted automatically.",
          autoSubmitted: true,
        });
        return;
      }

      if (recorded.action === "ignore") return;

      // Upload proof privately in background
      if (ev.photoBase64) {
        pendingProofs.current.push(uploadEvidenceFn({
          data: { token, sessionId: sessionIdRef.current, kind: ev.reason, mime: "image/jpeg", base64: ev.photoBase64 },
        }).then((u) => {
          if (u.ok) evidenceLogRef.current.push({ kind: ev.reason === "faces" ? "faces" : "sound", path: u.path, note: `${ev.reason} snapshot`, at: ev.at });
        }));
      }
      if (ev.audioBase64 && ev.audioMime) {
        pendingProofs.current.push(uploadEvidenceFn({
          data: { token, sessionId: sessionIdRef.current, kind: "sound", mime: ev.audioMime, base64: ev.audioBase64 },
        }).then((u) => {
          if (u.ok) evidenceLogRef.current.push({ kind: "sound", path: u.path, note: "Audio recording captured", at: ev.at });
        }));
      }

      const count = ev.reason === "faces" ? recorded.faceWarnings : recorded.soundWarnings;
      const label = ev.reason === "faces" ? "Camera" : "Sound";
      const proof = {
        ...(ev.photoDataUrl ? { photoDataUrl: ev.photoDataUrl } : {}),
        ...(ev.audioDataUrl ? { audioDataUrl: ev.audioDataUrl } : {}),
      };
      if (recorded.action === "ignore") return;
      if (recorded.action === "reminder") {
        setProofAlert({
          title: `${label} Reminder — Warning ${count}/4`,
          message: "समस्या अभी भी दिखाई दे रही है। यह केवल याद दिलाने वाला संदेश है; नई warning या समय की कटौती नहीं हुई है। अगली गिनी जाने वाली warning तय अंतराल के बाद होगी।",
          autoSubmitted: false,
          ...proof,
        });
      } else if (recorded.action === "submit") {
        void finishExam(true, `Fourth ${label.toLowerCase()} interruption.`, {
          title: `Final Warning 4/4 — ${label} Auto-Submit`,
          message: "चौथी warning पर परीक्षा स्वतः सबमिट हो रही है। फोटो/ऑडियो समीक्षा के लिए सुरक्षित हैं; ये पहचान या नकल का निर्णायक प्रमाण नहीं हैं।",
          autoSubmitted: true,
          ...proof,
        });
      } else {
        setProofAlert({
          title: `${label} Warning ${count}/4${recorded.penaltySeconds ? " (-3 Min Penalty)" : " (No Penalty)"}`,
          message: `${recorded.penaltySeconds ? "समय में से 3 मिनट काटे गए हैं (परीक्षा के पहले 8 मिनट सुरक्षित हैं)।" : "पहली warning पर कोई समय penalty नहीं है।"} अगली warning ${count === 1 ? "5" : count === 2 ? "3" : "2"} मिनट के बाद, समस्या फिर दिखने पर आएगी। चौथी warning पर auto-submit होगा।`,
          autoSubmitted: false,
          ...proof,
        });
      }
    },
    [finishExam, signalFn, step, token, uploadEvidenceFn, mode],
  );

  const handleAutoCapture = useCallback(
    (base64: string) => {
      pendingProofs.current.push(uploadEvidenceFn({
        data: { token, sessionId: sessionIdRef.current, kind: "photo", mime: "image/jpeg", base64 },
      }).then((u) => {
        if (u.ok) evidenceLogRef.current.push({ kind: "photo", path: u.path, note: "Periodic auto-capture", at: new Date().toISOString() });
      }));
    },
    [token, uploadEvidenceFn],
  );

  const proctor = useExamProctoring(step === "active" && !submittedRef.current, handleProctorViolation, handleAutoCapture);

  useEffect(() => { if (step === "result") proctor.stop(); }, [step, proctor.stop]);

  // Step 2: Automatically run camera + mic check on entering preflight
  useEffect(() => {
    if (step === "preflight" && !proctor.ready && !proctor.checking && !proctor.error) {
      void proctor.prepare();
    }
  }, [step, proctor]);

  // Step 2 -> Step 3: Automatically advance as soon as camera + mic pass
  useEffect(() => {
    if (step === "preflight" && proctor.ready) {
      const t = setTimeout(() => setStep("ready"), 800);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [step, proctor.ready]);

  useEffect(() => {
    if(step !== "active" || submittedRef.current) return;
    const timer=setTimeout(() => { void progressFn({ data: { token,sessionId:sessionIdRef.current,answers:Object.entries(answers).map(([questionId,selectedOption])=>({questionId,selectedOption})) } }).catch(()=>setPaperError("Answers could not sync. Check your connection.")); },250);
    return () => clearTimeout(timer);
  }, [answers,step,progressFn,token]);

  // Countdown timer during active exam
  useEffect(() => {
    if (step !== "active" || !deadline) return;
    const id = setInterval(() => {
      const ts = Date.now();
      setNow(ts);
      if (remainingSeconds(deadline, ts) <= 0) {
        void finishExam(true, "Exam time completed.");
      }
    }, 1000);
    return () => clearInterval(id);
  }, [step, deadline, finishExam]);

  // Tab switch / blur guard during active exam
  useEffect(() => {
    if (step !== "active") return;
    const onVis = () => {
      if (document.hidden) void finishExam(true, "Exam tab hidden or switched.");
    };
    const onFullscreen = () => { if (!document.fullscreenElement && !submittedRef.current) void finishExam(true, "Fullscreen exited."); };
    document.addEventListener("visibilitychange", onVis);
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => { document.removeEventListener("visibilitychange", onVis); document.removeEventListener("fullscreenchange", onFullscreen); };
  }, [step, finishExam]);

  // 6-key keyboard controls with fourth-warning auto-submit
  useEffect(() => {
    if (step !== "active") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      e.preventDefault();
      if (proofAlert) { if (e.key === "Enter") setProofAlert(null); return; }
      const action = examKeyAction(e.key);
      const q = questions[currentIdx];
      if (action === "option-up") { setHighlight((h) => moveHighlight(h, -1, 4)); return; }
      if (action === "option-down") { setHighlight((h) => moveHighlight(h, 1, 4)); return; }
      if (action === "save" && q) { setAnswers((a) => ({ ...a, [q.id]: highlight })); return; }
      if (action === "previous") { setCurrentIdx((i) => Math.max(0, i - 1)); setHighlight(0); return; }
      if (action === "next") { setCurrentIdx((i) => Math.min(questions.length - 1, i + 1)); setHighlight(0); return; }
      if (action === "submit") { void finishExam(false, "Submitted by candidate."); return; }

      // Blocked key -> first three warnings, fourth auto-submit
      if (signalBusy.current) return;
      signalBusy.current = true;
      void signalFn({ data: { token, sessionId: sessionIdRef.current, eventId: crypto.randomUUID(), kind: "key", note: `Disallowed key: ${e.key}` } }).then((sig) => {
      signalBusy.current = false;
      const outcome = keyViolationOutcome(sig.keyWarnings - 1);
      setKeyWarnings(outcome.count);
      window.__lovableEvents?.track?.("project.exam_proctor_signal", { mode, source: "keyboard", action: sig.action, face_warnings: sig.faceWarnings, audio_warnings: sig.soundWarnings, key_warnings: sig.keyWarnings, penalty_seconds: sig.penaltySeconds });
      evidenceLogRef.current.push({ kind: "key", note: `Blocked key "${e.key}" (warning ${outcome.count}/${EXAM_RULES.maxKeyWarnings})`, at: new Date().toISOString() });
      if (outcome.action === "submit") {
        void finishExam(true, `4th disallowed key warning ("${e.key}").`, {
          title: "Exam Auto-Submitted (4/4 Key Warnings)",
          message: `चौथी बार अनुमति से बाहर की कुंजी ("${e.key}") दबाने के कारण परीक्षा स्वतः सबमिट कर दी गई है।`,
          autoSubmitted: true,
        });
      } else {
        setProofAlert({
          title: `Key Warning ${outcome.count} of ${EXAM_RULES.maxKeyWarnings}`,
          message: `केवल 6 अनुमति प्राप्त कुंजियों (↑ ↓ ← → Enter Space) का उपयोग करें। "${e.key}" की अनुमति नहीं है। 4th warning पर परीक्षा स्वतः सबमिट हो जाएगी।`,
          autoSubmitted: false,
        });
      }
      }).catch(() => { signalBusy.current = false; setPaperError("Warning could not sync. Keep this page open."); });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [step, questions, currentIdx, highlight, keyWarnings, finishExam, proofAlert, signalFn, token, mode]);

  async function startExam() {
    if (!proctor.ready || !proctor.camOk || !proctor.micOk || !hasLiveExamDevices(proctor.stream?.getTracks() ?? [])) {
      setPaperError("Camera and microphone checks must pass before you start. Please retry the device check.");
      setStep("preflight");
      proctor.stop();
      return;
    }
    setLoadingPaper(true);
    setPaperError("");
    const res = await loadPaperFn({ data: { token, mode } });
    setLoadingPaper(false);
    if (res.error || !res.questions.length) {
      setPaperError(res.error ?? "Question paper could not be loaded.");
      return;
    }
    if (!res.sessionId || !res.deadline || !res.startedAt) { setPaperError("Could not start a secure session."); return; }
    sessionIdRef.current = res.sessionId;
    setFaceWarnings(res.faceWarnings ?? 0); setSoundWarnings(res.soundWarnings ?? 0); setKeyWarnings(res.keyWarnings ?? 0);
    setAnswers(Object.fromEntries((res.savedAnswers ?? []).map(a => [a.questionId,a.selectedOption])));
    setQuestions(res.questions);
    const startTs = Date.now();
    setStartedAt(new Date(res.startedAt).getTime());
    setDeadline(new Date(res.deadline).getTime());
    setNow(startTs);
    setStep("active");
    if (document.documentElement.requestFullscreen) {
      void document.documentElement.requestFullscreen().catch(() => {});
    }
    const snap = proctor.capturePhoto();
    if (snap) handleAutoCapture(snap.base64);
  }

  const rem = remainingSeconds(deadline, now);
  const phase = examPhase(rem);
  const currentQ = questions[currentIdx];
  const answeredCount = useMemo(() => Object.keys(answers).length, [answers]);

  return (
    <div className={`min-h-screen px-4 py-6 transition-colors sm:px-6 ${THEME_CLASSES[theme]}`}>
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Top Bar with Theme Chooser & Language */}
        <header className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${CARD_CLASSES[theme]}`}>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-primary">
              RILOYD Online Examination · {mode === "mock" ? "Mock Exam" : "Final Exam"}
            </p>
            <p className="text-sm font-semibold">
              {candidate.studentName} · {candidate.examCategory.label} <span className="opacity-70">({candidate.reference})</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-border/60 p-1 text-xs">
              <Palette className="ml-1 size-3.5 opacity-70" />
              {EXAM_THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTheme(t.id)}
                  className={`rounded px-2 py-1 font-medium transition ${theme === t.id ? "bg-primary text-primary-foreground" : "opacity-75 hover:opacity-100"}`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <Button type="button" size="sm" variant="outline" onClick={() => setLang((l) => (l === "en" ? "hi" : "en"))}>
              {lang === "en" ? "हिंदी में देखें" : "View in English"}
            </Button>
          </div>
        </header>

        {paperError && <div role="alert" className="border border-destructive p-3 text-sm text-destructive">{paperError}{failedSubmission.current && <Button onClick={() => { const failure = failedSubmission.current; if (failure) void finishExam(failure.auto, failure.reason); }}>Retry saving result</Button>}</div>}
        {/* Step 1: Proper Instructions + Checkbox */}
        {step === "instructions" && (
          <section className={`mx-auto max-w-3xl space-y-5 rounded-2xl border p-6 ${CARD_CLASSES[theme]}`}>
            <div className="flex items-center gap-2 text-primary">
              <ShieldCheck className="size-6" />
              <h1 className="text-2xl font-black uppercase">Before Your Examination — Instructions</h1>
            </div>
            <div className="grid gap-3 text-sm leading-relaxed sm:grid-cols-2">
              <div className="rounded-xl border border-border/70 p-4">
                <p className="font-bold">1. Paper Pattern & Marking</p>
                <ul className="mt-2 list-disc space-y-1 pl-4 opacity-90">
                  <li>Total Questions: <strong>{EXAM_RULES.questions}</strong> (Blueprint-based)</li>
                  <li>Duration: <strong>35 min</strong> main + <strong>5 min</strong> grace (40 min total)</li>
                  <li>Correct: <strong>+2</strong> · Wrong: <strong>-1.5</strong> · Unanswered: <strong>0</strong></li>
                </ul>
              </div>
              <div className="rounded-xl border border-border/70 p-4">
                <p className="font-bold">2. 6-Key Keyboard Controls</p>
                <ul className="mt-2 list-disc space-y-1 pl-4 opacity-90">
                  <li><strong>↑ / ↓</strong>: Option chunein · <strong>Enter</strong>: Answer save karein</li>
                  <li><strong>← / →</strong>: Previous / Next question · <strong>Space</strong>: Submit</li>
                  <li>Other keys: <strong>1st Warning → 2nd Warning → 3rd Warning → 4th Auto-Submit</strong></li>
                </ul>
              </div>
              <div className="rounded-xl border border-border/70 p-4 sm:col-span-2">
                <p className="font-bold">3. Camera & Microphone Proctoring Rules</p>
                <ul className="mt-2 list-disc space-y-1 pl-4 opacity-90">
                  <li>Exam ke dauran camera se images automatically capture hongi aur live preview dikhega.</li>
                  <li>Aapke alawa koi dusra vyakti frame mein aane ya sound aane par: <strong>1st warning: no penalty</strong>; 2nd warning 5 minutes baad, 3rd warning uske 3 minutes baad, aur <strong>4th warning uske 2 minutes baad: Auto-Submit</strong>. Har counted warning (2–4) par 3 minute time penalty; pehle 8 minute protected hain.</li>
                  <li>Problem repeat hone par har 15 seconds reminder aa sakta hai; reminders par extra penalty nahi lagegi. Camera aur sound warnings alag gini jayengi.</li>
                  <li>Tab change karne ya camera/mic band karne par exam turant auto-submit ho jayega.</li>
                </ul>
              </div>
            </div>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-primary/40 bg-primary/5 p-4 text-sm">
              <Checkbox checked={agreed} onCheckedChange={(v) => setAgreed(Boolean(v))} className="mt-0.5" />
              <span>Maine upar diye gaye sabhi exam instructions, 6-key rules, aur camera/microphone proctoring rules padh liye hain aur main inse sehmat hoon.</span>
            </label>
            <div className="flex justify-between">
              <Button asChild variant="outline"><Link to="/my-application">Back to My Application</Link></Button>
              <Button disabled={!agreed} onClick={() => setStep("preflight")}>Next: Auto Camera & Mic Check →</Button>
            </div>
          </section>
        )}

        {/* Step 2: Automatic Camera & Mic Check */}
        {step === "preflight" && (
          <section className={`mx-auto max-w-2xl space-y-5 rounded-2xl border p-6 text-center ${CARD_CLASSES[theme]}`}>
            <h2 className="text-xl font-black uppercase">Step 2: Automatic Camera & Microphone Check</h2>
            <p className="text-sm opacity-80">System apne aap aapka camera, microphone aur face frame check kar raha hai. Pass hote hi agle step par automatically chala jayega.</p>
            <LiveCameraPreview stream={proctor.stream} />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex items-center justify-center gap-2 rounded-xl border border-border/70 p-3 text-sm font-semibold">
                <Camera className="size-4 text-primary" />
                Camera & Face: {proctor.camOk ? <span className="text-emerald-600">Passed</span> : proctor.checking ? "Checking…" : "Pending"}
              </div>
              <div className="flex items-center justify-center gap-2 rounded-xl border border-border/70 p-3 text-sm font-semibold">
                <Mic className="size-4 text-primary" />
                Microphone: {proctor.micOk ? <span className="text-emerald-600">Passed</span> : proctor.checking ? "Checking…" : "Pending"}
              </div>
            </div>
            {proctor.checking && <p className="inline-flex items-center gap-2 text-sm text-primary"><LoaderCircle className="size-4 animate-spin" /> Checking devices automatically…</p>}
            {proctor.ready && <p className="inline-flex items-center gap-2 text-sm font-bold text-emerald-600"><CheckCircle2 className="size-4" /> All checks passed! Moving to Start Exam…</p>}
            {proctor.error && (
              <div className="space-y-3 rounded-xl border border-destructive/50 bg-destructive/10 p-4 text-sm text-destructive">
                <p>{proctor.error}</p>
                <Button type="button" variant="outline" onClick={() => void proctor.prepare()}>Retry Camera & Mic Check</Button>
              </div>
            )}
          </section>
        )}

        {/* Step 3: Ready -> Start Exam */}
        {step === "ready" && (
          <section className={`mx-auto max-w-2xl space-y-5 rounded-2xl border p-6 text-center ${CARD_CLASSES[theme]}`}>
            <CheckCircle2 className="mx-auto size-12 text-emerald-500" />
            <h2 className="text-2xl font-black uppercase">System Ready — Start {mode === "mock" ? "Mock Exam" : "Final Exam"}</h2>
            <p className="text-sm opacity-80">Camera, microphone aur face detection verified hain. Apni pasand ki theme aur language chunein aur exam shuru karein.</p>
            <LiveCameraPreview stream={proctor.stream} />
            {paperError && <p role="alert" className="text-sm font-semibold text-destructive">{paperError}</p>}
            <Button size="lg" disabled={loadingPaper} onClick={() => void startExam()} className="rounded-full px-8 font-bold">
              {loadingPaper ? <><LoaderCircle className="animate-spin" /> Loading Paper…</> : `Start ${mode === "mock" ? "Mock Exam" : "Final Exam"} Now`}
            </Button>
          </section>
        )}

        {/* Step 4: Active Exam */}
        {step === "active" && currentQ && (
          <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
            <section className={`space-y-5 rounded-2xl border p-5 sm:p-6 ${CARD_CLASSES[theme]}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
                <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
                  Q {currentIdx + 1} / {questions.length} · {currentQ.subject}
                </span>
                <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-black tabular-nums ${phase.grace ? "bg-destructive/15 text-destructive" : "bg-muted text-muted-foreground"}`}>
                  <Clock className="size-4" />
                  {phase.grace ? "Grace: " : ""}{fmtTime(phase.displaySeconds)}
                </span>
              </div>

              <div className="space-y-2">
                <h2 className="text-lg font-bold leading-snug">{lang === "hi" ? currentQ.hindi : currentQ.text}</h2>
                <p className="text-sm opacity-75">{lang === "hi" ? currentQ.text : currentQ.hindi}</p>
              </div>

              <div className="grid gap-2.5">
                {(lang === "hi" ? currentQ.options_hi : currentQ.options_en).map((opt, idx) => {
                  const saved = answers[currentQ.id] === idx;
                  const focused = highlight === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => { setHighlight(idx); setAnswers((a) => ({ ...a, [currentQ.id]: idx })); }}
                      className={`flex items-center gap-3 rounded-xl border p-3.5 text-left text-sm transition ${
                        saved ? "border-primary bg-primary/15 font-bold" : focused ? "border-primary/70 bg-primary/5" : "border-border/70 hover:border-primary/40"
                      }`}
                    >
                      <span className="grid size-7 shrink-0 place-items-center rounded-full border text-xs font-bold">{String.fromCharCode(65 + idx)}</span>
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-4">
                <div className="flex gap-2">
                  <Button type="button" variant="outline" disabled={currentIdx === 0} onClick={() => { setCurrentIdx((i) => Math.max(0, i - 1)); setHighlight(0); }}>← Previous</Button>
                  <Button type="button" variant="outline" disabled={currentIdx >= questions.length - 1} onClick={() => { setCurrentIdx((i) => Math.min(questions.length - 1, i + 1)); setHighlight(0); }}>Next →</Button>
                </div>
                <Button type="button" variant="destructive" disabled={submitting} onClick={() => void finishExam(false, "Submitted by candidate.")}>
                  {submitting ? "Submitting…" : "Submit Exam (Space)"}
                </Button>
              </div>
            </section>

            {/* Right Sidebar: Live Camera Preview + Face Guide + Warnings + Palette */}
            <aside className="space-y-4">
              <div className={`space-y-3 rounded-2xl border p-4 ${CARD_CLASSES[theme]}`}>
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="inline-flex items-center gap-1.5 text-emerald-500"><Camera className="size-3.5" /> Live Proctoring ON</span>
                  <span className="inline-flex items-center gap-1 opacity-80"><Volume2 className="size-3.5" /> Mic Active</span>
                </div>
                <LiveCameraPreview stream={proctor.stream} compact />
                <div className="grid grid-cols-3 gap-1.5 text-center text-[11px] font-semibold">
                  <div className="rounded-lg border border-border/70 p-1.5">Face: {faceWarnings}/{EXAM_RULES.maxProctorWarnings}</div>
                  <div className="rounded-lg border border-border/70 p-1.5">Sound: {soundWarnings}/{EXAM_RULES.maxProctorWarnings}</div>
                  <div className="rounded-lg border border-border/70 p-1.5">Keys: {keyWarnings}/{EXAM_RULES.maxKeyWarnings}</div>
                </div>
                <p className="flex items-center gap-1.5 text-[11px] opacity-75">
                  <Keyboard className="size-3.5 shrink-0" /> 6 Keys: ↑ ↓ Enter ← → Space
                </p>
              </div>

              <div className={`space-y-2 rounded-2xl border p-4 ${CARD_CLASSES[theme]}`}>
                <p className="text-xs font-bold uppercase">Questions ({answeredCount}/{questions.length} saved)</p>
                <div className="grid grid-cols-5 gap-1.5">
                  {questions.map((q, i) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => { setCurrentIdx(i); setHighlight(0); }}
                      className={`h-8 rounded-lg border text-xs font-bold ${
                        i === currentIdx ? "border-primary bg-primary text-primary-foreground"
                          : answers[q.id] !== undefined ? "border-emerald-500/60 bg-emerald-500/15"
                            : "border-border/70 opacity-75"
                      }`}
                    >
                      {i + 1}
                    </button>
                  ))}
                </div>
              </div>
            </aside>
          </div>
        )}

        {/* Step 5: Result Screen */}
        {step === "result" && result && (
          <section className={`mx-auto max-w-3xl space-y-5 rounded-2xl border p-6 ${CARD_CLASSES[theme]}`}>
            <h2 className="text-2xl font-black uppercase">{result.exam_mode === "mock" ? "Mock Exam" : "Final Exam"} Result</h2>
            {result.auto_submitted && (
              <p className="rounded-xl border border-destructive/50 bg-destructive/10 p-3 text-sm font-semibold text-destructive">
                Auto-submitted: {result.submission_reason}
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-border/70 p-4"><p className="text-xs opacity-70">Score</p><p className="text-2xl font-black">{result.score}</p></div>
              <div className="rounded-xl border border-border/70 p-4"><p className="text-xs opacity-70">Correct (+2)</p><p className="text-2xl font-black text-emerald-600">{result.correct_answers}</p></div>
              <div className="rounded-xl border border-border/70 p-4"><p className="text-xs opacity-70">Wrong (-1.5)</p><p className="text-2xl font-black text-destructive">{result.wrong_answers}</p></div>
              <div className="rounded-xl border border-border/70 p-4"><p className="text-xs opacity-70">Unanswered</p><p className="text-2xl font-black">{result.unanswered_questions}</p></div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {paperBlueprint.map((bp) => {
                const st = result.topic_stats.find((t) => t.topic === bp.topic);
                return (
                  <div key={bp.topic} className="flex items-center justify-between rounded-xl border border-border/70 px-3 py-2 text-xs">
                    <span className="font-semibold">{bp.english}</span>
                    <span className="tabular-nums">✓ {st?.correct ?? 0} · ✗ {st?.wrong ?? 0} · – {st?.unanswered ?? 0}</span>
                  </div>
                );
              })}
            </div>
            <Button asChild><Link to="/my-application">Back to My Application</Link></Button>
          </section>
        )}

        {/* Warning / Auto-Submit Modal with Photo & Audio Proof */}
        {proofAlert && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/75 p-4">
            <div className="max-h-[90dvh] overflow-y-auto w-full max-w-md space-y-4 rounded-2xl border border-destructive bg-card p-6 text-card-foreground shadow-2xl">
              <div className="flex items-center gap-2 text-destructive">
                {proofAlert.autoSubmitted ? <ShieldAlert className="size-6" /> : <AlertTriangle className="size-6" />}
                <h3 className="text-lg font-black">{proofAlert.title}</h3>
              </div>
              <p className="text-sm leading-relaxed">{proofAlert.message}</p>
              {proofAlert.photoDataUrl && (
                <div className="space-y-1">
                  <p className="text-xs font-bold uppercase text-muted-foreground">Captured Interruption Photo (Proof)</p>
                  <img src={proofAlert.photoDataUrl} alt="Captured proctoring proof" className="w-full rounded-xl border border-border" />
                </div>
              )}
              {proofAlert.audioDataUrl && (
                <div className="space-y-1">
                  <p className="text-xs font-bold uppercase text-muted-foreground">Captured Audio Recording (Proof)</p>
                  <audio controls src={proofAlert.audioDataUrl} className="w-full" />
                </div>
              )}
              <Button type="button" className="w-full" onClick={() => setProofAlert(null)}>
                {proofAlert.autoSubmitted ? "View Result" : "I Understand — Continue Exam"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}