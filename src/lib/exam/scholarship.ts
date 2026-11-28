import { applicationTypes } from "@/lib/education-support/rules";
export function qualifiesForCongratulations(mode: string, score: number, total: number) {
  return mode === "final" && Number.isFinite(score) && total > 0 && score / (total * 2) >= 0.8;
}
export type ExamApplication = { student_category: string; current_class: string | null; course_name: string | null; education_sector: string | null; application_type: string };
export function applicationExam(application: ExamApplication) {
  const category = application.student_category;
  const level = category === "school" ? (application.current_class ?? "").trim() : (application.course_name ?? "").trim();
  return { category, level, label: category === "school" ? `Class ${level}` : `${category} · ${level}`, applicationType: application.application_type, applicationLabel: applicationTypes[application.application_type as keyof typeof applicationTypes]?.en ?? application.application_type, sector: application.education_sector ?? "" };
}