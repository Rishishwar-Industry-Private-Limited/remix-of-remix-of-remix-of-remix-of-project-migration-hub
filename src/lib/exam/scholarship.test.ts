import { describe, expect, it } from "vitest";
import { applicationExam, qualifiesForCongratulations } from "./scholarship";
describe("scholarship exam rules", () => {
  it("qualifies final scores of 80% and above, not scores below 80%", () => {
    expect(qualifiesForCongratulations("final", 80, 50)).toBe(true);
    expect(qualifiesForCongratulations("final", 79.99, 50)).toBe(false);
    expect(qualifiesForCongratulations("final", 90, 50)).toBe(true);
  });
  it("does not create a scholarship congratulations letter for a mock result", () => {
    expect(qualifiesForCongratulations("mock", 100, 50)).toBe(false);
  });
  it("automatically selects class 4 from the application", () => {
    expect(applicationExam({ student_category: "school", current_class: "4", course_name: null, education_sector: null, application_type: "scholarship_25k" })).toEqual({ category: "school", level: "4", label: "Class 4", applicationType: "scholarship_25k", applicationLabel: "Scholarship up to ₹25,000", sector: "" });
  });
});