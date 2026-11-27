/** Mirrors the database: a round is passed when the jurors' average total is at least 24 out of 40. */
export const PITCH_PASS_MARK = 24;
export const PITCH_MAX = 40;
export const pitchRounds = [
  { key: "round_1", label: "Round 1" },
  { key: "round_2", label: "Round 2" },
  { key: "investor", label: "Investor round" },
] as const;
export type PitchRound = (typeof pitchRounds)[number]["key"];
export const pitchCriteria = [
  { key: "problem", label: "Problem" },
  { key: "market", label: "Market size" },
  { key: "innovation", label: "Innovation" },
  { key: "team", label: "Team" },
] as const;
export type PitchScore = { round: string; juror_id: string; problem: number; market: number; innovation: number; team: number; feedback: string };

export const scoreTotal = (s: Pick<PitchScore, "problem" | "market" | "innovation" | "team">) => s.problem + s.market + s.innovation + s.team;

export type RoundResult = { count: number; average: number | null; result: "pass" | "fail" | "pending" };
export function roundResult(scores: PitchScore[], round: PitchRound): RoundResult {
  const list = scores.filter(s => s.round === round);
  if (!list.length) return { count: 0, average: null, result: "pending" };
  const average = Math.round((list.reduce((a, s) => a + scoreTotal(s), 0) / list.length) * 10) / 10;
  return { count: list.length, average, result: average >= PITCH_PASS_MARK ? "pass" : "fail" };
}

/** Round 2 opens after Round 1 is passed; the Investor round after Round 2. */
export function roundOpen(scores: PitchScore[], round: PitchRound): boolean {
  if (round === "round_1") return true;
  return roundResult(scores, round === "round_2" ? "round_1" : "round_2").result === "pass";
}

/** Furthest round reached and whether the applicant is out. */
export function pitchStatus(scores: PitchScore[]): { label: string; shortlisted: boolean; rejected: boolean } {
  let label = "Waiting for Round 1"; let shortlisted = false; let rejected = false;
  for (const r of pitchRounds) {
    const res = roundResult(scores, r.key);
    if (res.result === "pending") break;
    if (res.result === "fail") { label = `Did not pass ${r.label}`; rejected = true; break; }
    label = `Passed ${r.label}`; shortlisted = true;
  }
  return { label, shortlisted, rejected };
}

export function isValidScore(n: number): boolean { return Number.isInteger(n) && n >= 1 && n <= 10; }
