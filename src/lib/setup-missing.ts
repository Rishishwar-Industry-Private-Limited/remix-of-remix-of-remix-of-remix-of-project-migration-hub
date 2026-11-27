// Browser-safe check for "this database has not run the latest setup SQL" (a table, column, function or
// storage folder is missing), so screens show one plain setup note instead of a raw database error.

const MISSING_CODES = new Set(['42P01', '42883', '42703', 'PGRST202', 'PGRST204', 'PGRST205']);
const MISSING_TEXT = /schema cache|(relation|function|column) .* does not exist|bucket not found/i;

export const SETUP_MISSING_MESSAGE =
  'This feature is not set up in the database yet. Admin: run the files in database/parts in order (part 1, 2, 3, then 4) in the Supabase SQL Editor — they only add what is missing and never remove data.';

export function isSetupMissing(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: unknown; message?: unknown };
  if (typeof e.code === 'string' && MISSING_CODES.has(e.code)) return true;
  return typeof e.message === 'string' && MISSING_TEXT.test(e.message);
}

/** The message to show for a failed database call: the setup note when the setup is missing, otherwise the fallback. */
export function setupAwareMessage(error: unknown, fallback: string): string {
  return isSetupMissing(error) ? SETUP_MISSING_MESSAGE : fallback;
}
