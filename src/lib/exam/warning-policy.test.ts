import { describe, expect, it } from "vitest";
import { nextProctorWarning, protectedProctorDeadline, type WarningState } from "./warning-policy";

const first: WarningState = { count: 0, startedAt: 0, lastWarningAt: null, lastSignalAt: null };
describe("requested camera/sound timing", () => {
  it("does not penalise the first warning", () => {
    expect(nextProctorWarning(first, 0, 6)).toEqual({ action: "warn", count: 1, penaltySeconds: 0 });
  });
  it("waits five minutes for warning two and deducts three minutes", () => {
    const state = { ...first, count: 1, lastWarningAt: 0, lastSignalAt: 0 };
    expect(nextProctorWarning(state, 299_999, 6).action).toBe("reminder");
    expect(nextProctorWarning(state, 300_000, 6)).toEqual({ action: "warn", count: 2, penaltySeconds: 180 });
  });
  it("waits three minutes between warnings two and three", () => {
    const state = { ...first, count: 2, lastWarningAt: 300_000, lastSignalAt: 300_000 };
    expect(nextProctorWarning(state, 479_999, 6).action).toBe("reminder");
    expect(nextProctorWarning(state, 480_000, 6).count).toBe(3);
  });
  it("waits two minutes between warnings three and four", () => {
    const state = { ...first, count: 3, lastWarningAt: 480_000, lastSignalAt: 480_000 };
    expect(nextProctorWarning(state, 599_999, 6).action).toBe("reminder");
    expect(nextProctorWarning(state, 600_000, 6)).toEqual({ action: "warn", count: 4, penaltySeconds: 180 });
  });
  it("allows repeat reminders every fifteen seconds without additional penalty", () => {
    const state = { ...first, count: 1, lastWarningAt: 0, lastSignalAt: 0 };
    expect(nextProctorWarning(state, 14_999, 6).action).toBe("ignore");
    expect(nextProctorWarning(state, 15_000, 6)).toEqual({ action: "reminder", count: 1, penaltySeconds: 0 });
  });
  it("protects eight minutes of exam time from penalties and forced warning submission", () => {
    const state = { ...first, count: 3, lastWarningAt: 0, lastSignalAt: 0 };
    expect(nextProctorWarning(state, 479_999, 4).action).toBe("reminder");
    expect(nextProctorWarning(state, 480_000, 4).action).toBe("submit");
    expect(protectedProctorDeadline(500_000, 0, 180)).toBe(480_000);
  });
  it("keeps the final count configurable until the applicant policy is confirmed", () => {
    const state = { ...first, count: 3, lastWarningAt: 480_000, lastSignalAt: 480_000 };
    expect(nextProctorWarning(state, 600_000, 4).action).toBe("submit");
    expect(nextProctorWarning(state, 600_000, 6).action).toBe("warn");
  });
});