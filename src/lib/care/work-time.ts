export function clampSeconds(value: number, max = 120) {
  return Number.isFinite(value) ? Math.min(max, Math.max(0, Math.floor(value))) : 0;
}
/** Count only the overlap with the last-input activity window. No input content is stored. */
export function timeSlice(from: number, to: number, lastInput: number, visible: boolean) {
  if (!visible || to <= from) return { open: 0, active: 0 };
  // An unexpectedly suspended visible tab must not backfill hours on resume.
  const end = Math.min(to, from + 120_000);
  const open = Math.max(0, (end - from) / 1000);
  const active = Math.min(open, Math.max(0, (Math.min(end, lastInput + 60_000) - Math.max(from, lastInput)) / 1000));
  return { open, active };
}
export function isMissingSetup(error: { code?: string } | null | undefined) {
  return !!error?.code && ['42P01', 'PGRST205', '42883', 'PGRST202'].includes(error.code);
}
