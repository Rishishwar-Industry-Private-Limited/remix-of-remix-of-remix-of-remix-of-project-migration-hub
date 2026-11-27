// One-tap call from the CRM: dialler link + what gets written in the lead's activity (tested).
/** Phone dialler link. Indian 10-digit mobiles get +91; anything with fewer than 10 digits gives null (no Call button). */
export function telHref(phone: string | null | undefined): string | null {
  const raw = String(phone ?? '').trim();
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) return null;
  if (raw.startsWith('+')) return `tel:+${digits}`;
  if (digits.length === 10) return `tel:+91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `tel:+91${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith('91')) return `tel:+${digits}`;
  return `tel:+${digits}`;
}

export const callOutcomes = [
  ['connected', 'Connected — spoke to them'],
  ['no_answer', 'No answer'],
  ['busy', 'Busy / cut the call'],
  ['switched_off', 'Switched off / not reachable'],
  ['wrong_number', 'Wrong number'],
  ['call_back', 'Asked to call back later'],
] as const;
export type CallOutcome = typeof callOutcomes[number][0];

/** Logged as a "call" activity the moment the Call button is tapped, so it counts towards the calls target. */
export function callStartedBody(customer: string, at: Date = new Date()): string {
  const time = at.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });
  return `Called ${customer.trim() || 'the customer'} from the CRM at ${time}.`;
}

/** The note saved after the call (a "note" activity, so one call is never counted twice). */
export function callOutcomeBody(outcome: CallOutcome, note: string): string {
  const label = callOutcomes.find(o => o[0] === outcome)?.[1] ?? 'Call';
  const extra = note.trim();
  return `Call result: ${label}${extra ? `\n${extra}` : ''}`;
}
