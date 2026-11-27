import { describe, expect, it } from "vitest";
import { isValidScore, pitchStatus, roundOpen, roundResult, type PitchScore } from "./pitch";

const s = (round: string, each: number, juror = "j1"): PitchScore => ({ round, juror_id: juror, problem: each, market: each, innovation: each, team: each, feedback: "" });

describe("pitch scorecards", () => {
  it("passes a round at an average of 24 out of 40", () => {
    expect(roundResult([s("round_1", 6)], "round_1")).toEqual({ count: 1, average: 24, result: "pass" });
    expect(roundResult([s("round_1", 6), s("round_1", 5, "j2")], "round_1")).toEqual({ count: 2, average: 22, result: "fail" });
  });
  it("is pending until a juror scores", () => {
    expect(roundResult([], "round_2").result).toBe("pending");
  });
  it("opens Round 2 only after Round 1 is passed, and the Investor round after Round 2", () => {
    expect(roundOpen([], "round_2")).toBe(false);
    expect(roundOpen([s("round_1", 7)], "round_2")).toBe(true);
    expect(roundOpen([s("round_1", 7)], "investor")).toBe(false);
    expect(roundOpen([s("round_1", 7), s("round_2", 8)], "investor")).toBe(true);
  });
  it("reports the furthest round reached", () => {
    expect(pitchStatus([s("round_1", 7), s("round_2", 3)])).toEqual({ label: "Did not pass Round 2", shortlisted: true, rejected: true });
    expect(pitchStatus([s("round_1", 7)])).toMatchObject({ label: "Passed Round 1", shortlisted: true, rejected: false });
  });
  it("accepts whole scores from 1 to 10 only", () => {
    expect([0, 1, 10, 11, 5.5].map(isValidScore)).toEqual([false, true, true, false, false]);
  });
});
