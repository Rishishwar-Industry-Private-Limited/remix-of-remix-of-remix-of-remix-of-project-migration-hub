// Staff WhatsApp number check before any dashboard opens: a 6-digit code sent on WhatsApp.
// Browser-safe rules (tested); the server functions apply them and store only a hash of the code.
export const CODE_MINUTES = 10;
export const MAX_TRIES = 5;
export const RESEND_SECONDS = 60;
export const MAX_SENDS_PER_DAY = 5;

export type VerifyRow = { phone: string; verified_at: string | null; code_hash: string | null; code_expires_at: string | null; tries: number; sends_today: number; last_sent_at: string | null; sends_day: string | null };

/** Who must verify: every staff dashboard user except Admin (Admin sets WhatsApp up). Nobody is blocked while no sender is connected. */
export function mustVerify(o: { isAdmin: boolean; senderReady: boolean; setupReady: boolean; row: Pick<VerifyRow, 'verified_at'> | null }) {
  if (o.isAdmin || !o.senderReady || !o.setupReady) return false;
  return !o.row?.verified_at;
}

export function canSendCode(row: VerifyRow | null, today: string, now = Date.now()): { ok: true } | { ok: false; reason: string } {
  if (!row) return { ok: true };
  if (row.last_sent_at && now - Date.parse(row.last_sent_at) < RESEND_SECONDS * 1000) return { ok: false, reason: `Please wait ${RESEND_SECONDS} seconds before asking for a new code.` };
  if (row.sends_day === today && row.sends_today >= MAX_SENDS_PER_DAY) return { ok: false, reason: 'Too many codes today. Try again tomorrow or ask Admin.' };
  return { ok: true };
}

export type CheckResult = 'ok' | 'expired' | 'wrong' | 'locked' | 'none';
export function checkCode(row: VerifyRow | null, givenHash: string, now = Date.now()): CheckResult {
  if (!row?.code_hash || !row.code_expires_at) return 'none';
  if (row.tries >= MAX_TRIES) return 'locked';
  if (now > Date.parse(row.code_expires_at)) return 'expired';
  return row.code_hash === givenHash ? 'ok' : 'wrong';
}

export const codeText = (code: string) => `Your RILOYD dashboard code is ${code}. It is valid for ${CODE_MINUTES} minutes. Do not share it with anyone.`;
