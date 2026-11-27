export const paperBlueprint = [
  { topic: "indian-history", hindi: "भारतीय गौरवशाली इतिहास", english: "Indian heritage & history", count: 7 },
  { topic: "gk", hindi: "सामान्य ज्ञान", english: "General knowledge", count: 7 },
  { topic: "syllabus", hindi: "गहन पाठ्यक्रम · कक्षा 9–10", english: "Analytical syllabus · Class 9–10", count: 26 },
  { topic: "world-history", hindi: "विश्व इतिहास", english: "World history", count: 3 },
  { topic: "indian-geography", hindi: "भारतीय भूगोल", english: "Indian geography", count: 2 },
  { topic: "freedom-fighters", hindi: "स्वतंत्रता सेनानी", english: "Freedom fighters", count: 3 },
  { topic: "indian-forces", hindi: "भारतीय सशस्त्र सेनाएँ", english: "Indian armed forces", count: 2 },
] as const;

export type QuestionTopic = (typeof paperBlueprint)[number]["topic"];
export const VALID_TOPICS = new Set<string>(paperBlueprint.map((b) => b.topic));

export type ExamMode = "mock" | "final";
export type ExamTheme = "riloyd" | "dark" | "paper" | "contrast";

export const EXAM_THEMES: { id: ExamTheme; label: string; hindi: string }[] = [
  { id: "riloyd", label: "RILOYD Light", hindi: "सामान्य लाइट" },
  { id: "dark", label: "Focus Dark", hindi: "डार्क थीम" },
  { id: "paper", label: "Warm Paper", hindi: "पेपर थीम" },
  { id: "contrast", label: "High Contrast", hindi: "हाई कॉन्ट्रास्ट" },
];

export const EXAM_RULES = {
  questions: 50,
  mainSeconds: 35 * 60,
  graceSeconds: 5 * 60,
  seconds: 40 * 60,
  correct: 2,
  wrong: -1.5,
  unanswered: 0,
  penaltySeconds: 5 * 60,
  penaltyMarks: 3,
  maxKeyWarnings: 3, // 1st warn, 2nd warn, 3rd auto-submit
  maxProctorWarnings: 2, // 1st warn + 5 min penalty, 2nd direct auto-submit
} as const;

export function examPhase(secondsRemaining: number) {
  return {
    grace: secondsRemaining <= EXAM_RULES.graceSeconds,
    displaySeconds: Math.max(
      0,
      secondsRemaining > EXAM_RULES.graceSeconds
        ? secondsRemaining - EXAM_RULES.graceSeconds
        : secondsRemaining,
    ),
  };
}

export function calculateScore(correct: number, wrong: number, totalQuestions: number = EXAM_RULES.questions, penalty = 0) {
  if (
    ![correct, wrong, totalQuestions].every(Number.isInteger) ||
    correct < 0 || wrong < 0 || totalQuestions <= 0 ||
    correct + wrong > totalQuestions ||
    !Number.isFinite(penalty) || penalty < 0 || penalty > 100
  ) {
    throw new Error("Invalid answer counts or penalty");
  }
  return {
    correct,
    wrong,
    unanswered: totalQuestions - correct - wrong,
    penalty,
    score: Number((correct * EXAM_RULES.correct + wrong * EXAM_RULES.wrong - penalty).toFixed(2)),
  };
}

export function remainingSeconds(deadline: number, now: number) {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function penalisedDeadline(deadline: number) {
  return deadline - EXAM_RULES.penaltySeconds * 1000;
}

// 6-key keyboard controls
export type ExamKeyAction = "option-up" | "option-down" | "save" | "previous" | "next" | "submit" | "blocked";
const KEY_MAP: Record<string, ExamKeyAction> = {
  ArrowUp: "option-up",
  ArrowDown: "option-down",
  Enter: "save",
  ArrowLeft: "previous",
  ArrowRight: "next",
  " ": "submit",
};
export const allowedExamKeys = Object.keys(KEY_MAP);
export function examKeyAction(key: string): ExamKeyAction {
  return KEY_MAP[key] ?? "blocked";
}
export function moveHighlight(current: number, direction: 1 | -1, count: number) {
  return count < 1 ? 0 : (current + direction + count) % count;
}

// Key violation: 1st warning, 2nd warning, 3rd direct auto-submit
export function keyViolationOutcome(previousCount: number): { count: number; action: "warn1" | "warn2" | "submit" } {
  const count = previousCount + 1;
  if (count >= EXAM_RULES.maxKeyWarnings) return { count, action: "submit" };
  return { count, action: count === 1 ? "warn1" : "warn2" };
}

// Human/Face or Sound interruption: 1st warning + 5 min penalty, 2nd direct auto-submit
export function proctorViolationOutcome(previousCount: number): { count: number; action: "warn-penalty" | "submit" } {
  const count = previousCount + 1;
  if (count >= EXAM_RULES.maxProctorWarnings) return { count, action: "submit" };
  return { count, action: "warn-penalty" };
}

export type CameraPreflightStatus = "ready" | "unusable-frame" | "no-face" | "multiple-faces";
export function assessCameraFrame({ meanLuma, contrast, faces }: { meanLuma: number; contrast: number; faces: number }): CameraPreflightStatus {
  if (![meanLuma, contrast].every(Number.isFinite) || !Number.isInteger(faces) || faces < 0) {
    throw new Error("Invalid camera preflight measurement");
  }
  if (meanLuma < 0.035 || contrast < 0.012) return "unusable-frame";
  if (faces === 0) return "no-face";
  if (faces > 1) return "multiple-faces";
  return "ready";
}

export function detectsSound(samples: Float32Array) {
  if (!samples.length) return false;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i]! * samples[i]!;
  return Math.sqrt(sum / samples.length) >= 0.025;
}

export function detectsSecondFace(count: number) {
  return count >= 2;
}

export function optionInLanguage(option: string, language: string) {
  const split = option.indexOf(" / ");
  if (split >= 0) return language === "hi" ? option.slice(split + 3) : option.slice(0, split);
  return language === "hi" ? option.replace(/\bcm\b/g, "सेमी").replace(/\bm\b/g, "मीटर") : option;
}

export type ExamQuestionItem = {
  id: string;
  topic: QuestionTopic;
  subject: string;
  text: string;
  hindi: string;
  options_en: [string, string, string, string];
  options_hi: [string, string, string, string];
  correct: number;
  source: string;
  explanation: string;
};

export type BulkQuestionDraft = {
  topic: QuestionTopic;
  subject: string;
  question_en: string;
  question_hi: string;
  options_en: [string, string, string, string];
  options_hi: [string, string, string, string];
  correct_option: number;
  source: string;
  rationale: string;
};

/** Parse JSON array or CSV/TSV text into validated bulk question drafts. */
export function parseBulkQuestions(raw: string): { items: BulkQuestionDraft[]; errors: string[] } {
  const trimmed = raw.trim();
  if (!trimmed) return { items: [], errors: ["Input is empty."] };
  const items: BulkQuestionDraft[] = [];
  const errors: string[] = [];

  const pushRow = (r: Record<string, unknown>, idx: number) => {
    const topic = String(r["topic"] ?? "").trim();
    const subject = String(r["subject"] ?? "").trim() || "General";
    const question_en = String(r["question_en"] ?? r["text"] ?? "").trim();
    const question_hi = String(r["question_hi"] ?? r["hindi"] ?? question_en).trim();
    let options_en: string[] = [];
    let options_hi: string[] = [];
    if (Array.isArray(r["options_en"])) options_en = r["options_en"].map(String);
    else if (Array.isArray(r["options"])) options_en = r["options"].map(String);
    else options_en = [r["opt1"], r["opt2"], r["opt3"], r["opt4"]].map((v) => String(v ?? "").trim());
    if (Array.isArray(r["options_hi"])) options_hi = r["options_hi"].map(String);
    else if (r["opt1_hi"] !== undefined) options_hi = [r["opt1_hi"], r["opt2_hi"], r["opt3_hi"], r["opt4_hi"]].map((v) => String(v ?? "").trim());
    else options_hi = options_en.map((o) => optionInLanguage(o, "hi"));

    const rawCorrect = Number(r["correct_option"] ?? r["correct"]);
    const correct_option = Number.isInteger(rawCorrect) ? rawCorrect : -1;
    if (!VALID_TOPICS.has(topic)) { errors.push(`Row ${idx}: invalid topic "${topic}".`); return; }
    if (!question_en) { errors.push(`Row ${idx}: missing question_en.`); return; }
    if (options_en.length !== 4 || options_en.some((o) => !o)) { errors.push(`Row ${idx}: exactly 4 non-empty options required.`); return; }
    if (correct_option < 0 || correct_option > 3) { errors.push(`Row ${idx}: correct_option must be 0, 1, 2, or 3.`); return; }
    items.push({
      topic: topic as QuestionTopic,
      subject,
      question_en,
      question_hi,
      options_en: [options_en[0]!, options_en[1]!, options_en[2]!, options_en[3]!],
      options_hi: [options_hi[0] || options_en[0]!, options_hi[1] || options_en[1]!, options_hi[2] || options_en[2]!, options_hi[3] || options_en[3]!],
      correct_option,
      source: String(r["source"] ?? "").trim(),
      rationale: String(r["rationale"] ?? r["explanation"] ?? "").trim(),
    });
  };

  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (!Array.isArray(parsed)) return { items: [], errors: ["JSON must be an array of question objects."] };
      parsed.forEach((row, i) => pushRow((row ?? {}) as Record<string, unknown>, i + 1));
      return { items, errors };
    } catch {
      return { items: [], errors: ["Invalid JSON syntax."] };
    }
  }

  // CSV / TSV fallback: header line required
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { items: [], errors: ["Provide a header row and at least one question row."] };
  const sep = lines[0]!.includes("\t") ? "\t" : ",";
  const splitLine = (line: string) => {
    const cols: string[] = [];
    let cur = ""; let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (ch === '"') { inQ = !inQ; continue; }
      if (ch === sep && !inQ) { cols.push(cur.trim()); cur = ""; continue; }
      cur += ch;
    }
    cols.push(cur.trim());
    return cols;
  };
  const headers = splitLine(lines[0]!).map((h) => h.toLowerCase());
  for (let i = 1; i < lines.length; i++) {
    const vals = splitLine(lines[i]!);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => { obj[h] = vals[idx] ?? ""; });
    pushRow(obj, i);
  }
  return { items, errors };
}