import { describe, expect, it } from "vitest";
import { canReplaceLetter, validIssueDate, validReleaseDate } from "./issue-policy";
describe("letter issue policy", () => {
  it("allows Admin replacement through exactly three days, not afterwards", () => {
    const approved = "2026-11-18T10:00:00Z";
    expect(canReplaceLetter(true,"approved",approved,Date.parse("2026-11-21T10:00:00Z"))).toBe(true);
    expect(canReplaceLetter(true,"approved",approved,Date.parse("2026-11-21T10:00:00.001Z"))).toBe(false);
  });
  it("blocks staff replacement", () => expect(canReplaceLetter(false,"approved","2026-11-27T10:00:00Z",Date.parse("2026-11-27T11:00:00Z"))).toBe(false));
  it("allows 18 to 27 November until a 27 November letter is issued", () => {
    expect(validIssueDate("2026-11-22","2026-11-18","2026-11-27")).toBe(true);
    expect(validIssueDate("2026-11-22","2026-11-27","2026-11-27")).toBe(false);
    expect(validIssueDate("2026-11-27","2026-11-27","2026-11-27")).toBe(true);
    expect(validIssueDate("2026-11-28","2026-11-27","2026-11-27")).toBe(false);
  });
  it("release must be on or after issue", () => {
    expect(validReleaseDate("2026-11-27","2026-11-28")).toBe(true);
    expect(validReleaseDate("2026-11-27","2026-11-26")).toBe(false);
  });
});