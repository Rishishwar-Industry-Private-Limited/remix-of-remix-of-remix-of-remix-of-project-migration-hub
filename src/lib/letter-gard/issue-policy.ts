export const REPLACEMENT_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;
export function canReplaceLetter(admin: boolean, status: string, approvedAt: string | null, now = Date.now()) {
  if (!admin || status !== "approved" || !approvedAt) return false;
  const elapsed = now - Date.parse(approvedAt);
  return Number.isFinite(elapsed) && elapsed >= 0 && elapsed <= REPLACEMENT_WINDOW_MS;
}
export function validIssueDate(issue: string, last: string | null, today: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(issue) && issue <= today && (!last || issue >= last);
}
export function validReleaseDate(issue: string, release: string | null) {
  return !release || release >= issue;
}