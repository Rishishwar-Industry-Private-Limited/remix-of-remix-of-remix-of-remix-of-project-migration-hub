import { describe, expect, it } from "vitest";
import {
  calculateScore, EXAM_RULES, examKeyAction, paymentAllowsExam, keyViolationOutcome,
  paperBlueprint, parseBulkQuestions, penalisedDeadline, proctorViolationOutcome,
} from "./rules";

describe("exam rules", () => {
 it("only verified paid applicants can access exams", () => { expect(paymentAllowsExam("paid")).toBe(true); for(const status of ["pending","reference_submitted","rejected"]) expect(paymentAllowsExam(status)).toBe(false); });
 it("preserves quotes and multiline questions in bulk CSV", () => { const r=parseBulkQuestions('topic,question_en,opt1,opt2,opt3,opt4,correct_option\ngk,"Line 1\nSay ""hello""",A,B,C,D,0'); expect(r.errors).toEqual([]); expect(r.items[0]?.question_en).toBe('Line 1\nSay "hello"'); });
  it("sums the paper blueprint to 50 questions", () => {
    expect(paperBlueprint.reduce((sum, b) => sum + b.count, 0)).toBe(EXAM_RULES.questions);
  });

  it("scores +2 for correct, -1.5 for wrong, and 0 for unanswered", () => {
    const res = calculateScore(30, 10, 50, 0);
    expect(res.score).toBe(45);
    expect(res.unanswered).toBe(10);
  });

  it("enforces 6 allowed keys and fourth-warning auto-submit for disallowed keys", () => {
    expect(examKeyAction("ArrowUp")).toBe("option-up");
    expect(examKeyAction("Enter")).toBe("save");
    expect(examKeyAction(" ")).toBe("submit");
    expect(examKeyAction("a")).toBe("blocked");
    expect(keyViolationOutcome(0)).toEqual({ count: 1, action: "warn1" });
    expect(keyViolationOutcome(1)).toEqual({ count: 2, action: "warn2" });
    expect(keyViolationOutcome(2)).toEqual({ count: 3, action: "warn2" });
    expect(keyViolationOutcome(3)).toEqual({ count: 4, action: "submit" });
  });

  it("keeps warning one free, penalises later warnings by three minutes, and submits on four", () => {
    expect(proctorViolationOutcome(0)).toEqual({ count: 1, action: "warn" });
    expect(proctorViolationOutcome(1)).toEqual({ count: 2, action: "warn-penalty" });
    expect(proctorViolationOutcome(2)).toEqual({ count: 3, action: "warn-penalty" });
    expect(proctorViolationOutcome(3)).toEqual({ count: 4, action: "submit" });
    expect(penalisedDeadline(1000_000)).toBe(1000_000 - 3 * 60 * 1000);
  });

  it("parses valid CSV and rejects invalid blueprint topics in bulk upload", () => {
    const csv = `topic,subject,question_en,question_hi,opt1,opt2,opt3,opt4,correct_option
gk,GK,"Capital of India?","भारत की राजधानी?","Mumbai","New Delhi","Pune","Goa",1`;
    const ok = parseBulkQuestions(csv);
    expect(ok.errors).toEqual([]);
    expect(ok.items).toHaveLength(1);
    expect(ok.items[0]?.correct_option).toBe(1);

    const bad = parseBulkQuestions(`topic,subject,question_en,opt1,opt2,opt3,opt4,correct_option\ninvalid-topic,GK,"Q","A","B","C","D",0`);
    expect(bad.errors.length).toBeGreaterThan(0);
  });
});