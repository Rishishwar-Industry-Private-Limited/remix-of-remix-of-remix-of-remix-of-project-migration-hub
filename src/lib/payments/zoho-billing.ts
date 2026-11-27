// Zoho Checkout / Billing payment notifications: read the payment ID, bank reference (UTR), amount and payer
// from a webhook body, and match a form's payer to it. Browser-safe and tested; the webhook route stores the result.
export type ZohoPayment = { paymentId: string; reference: string; utr: string; amountPaise: number; email: string; phone: string; name: string; paidAt: string };

const str = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');
const ref = (v: unknown) => { const s = str(v).replace(/\s+/g, ''); return /^[A-Za-z0-9._/-]{4,80}$/.test(s) ? s : ''; };
export const phoneDigits = (v: string) => { const d = v.replace(/\D/g, ''); return d.length > 10 ? d.slice(-10) : d; };

/** Depth-first search for the first non-empty value among keys (Zoho nests payment data differently per event). */
function find(obj: unknown, keys: string[], depth = 0): unknown {
  if (!obj || typeof obj !== 'object' || depth > 6) return undefined;
  const rec = obj as Record<string, unknown>;
  for (const k of keys) if (rec[k] !== undefined && rec[k] !== null && str(rec[k]) !== '') return rec[k];
  for (const v of Object.values(rec)) { const hit = find(v, keys, depth + 1); if (hit !== undefined) return hit; }
  return undefined;
}

export function parseZohoPayment(body: unknown): ZohoPayment | null {
  const root = body && typeof body === 'object' && 'payment' in (body as object) ? (body as { payment: unknown }).payment
    : body && typeof body === 'object' && 'data' in (body as object) ? (body as { data: unknown }).data : body;
  const paymentId = ref(find(root, ['payment_id', 'paymentid', 'transaction_id']));
  if (!paymentId) return null;
  const amount = Number(str(find(root, ['amount', 'payment_amount', 'total'])).replace(/,/g, ''));
  if (!(amount > 0)) return null;
  const email = str(find(root, ['email', 'customer_email', 'email_id'])).toLowerCase().slice(0, 254);
  const phone = phoneDigits(str(find(root, ['mobile', 'phone', 'mobile_phone', 'customer_phone'])));
  return {
    paymentId, amountPaise: Math.round(amount * 100), email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '', phone: phone.length === 10 ? phone : '',
    reference: ref(find(root, ['reference_number', 'gateway_transaction_id', 'reference_id'])) || paymentId,
    utr: ref(find(root, ['utr', 'bank_reference_number', 'bank_reference', 'rrn', 'bank_transaction_id'])),
    name: str(find(root, ['customer_name', 'name', 'display_name'])).slice(0, 120),
    paidAt: str(find(root, ['date', 'payment_date', 'created_time'])).slice(0, 40),
  };
}

export type StoredZohoPayment = { payment_id: string; utr: string; amount_paise: number; email: string; phone: string; received_at: string; claimed: boolean };
/** Newest unclaimed payment of the right amount from this payer (email or mobile) received in the last 6 hours. */
export function matchZohoPayment(rows: StoredZohoPayment[], payer: { email: string; phone: string; amountPaise: number }, now = Date.now()): StoredZohoPayment | null {
  const email = payer.email.trim().toLowerCase(); const phone = phoneDigits(payer.phone);
  const hits = rows.filter(r => !r.claimed && r.amount_paise === payer.amountPaise && now - Date.parse(r.received_at) <= 6 * 3600e3
    && ((email && r.email === email) || (phone.length === 10 && r.phone === phone)));
  return hits.sort((a, b) => Date.parse(b.received_at) - Date.parse(a.received_at))[0] ?? null;
}

/** Constant-time comparison of the shared webhook key. */
export function sameKey(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}

/**
 * Auto + manual checking: a payment that Zoho reported (and that this payer claimed) is verified at once;
 * anything else (Zoho not set up, or Zoho has no matching payment) waits for a team member to check it by hand.
 */
export const ZOHO_AUTO_PROVIDER = 'zoho_auto';
export function statusAfterZohoCheck(matchedZoho: boolean): 'paid' | 'reference_submitted' {
  return matchedZoho ? 'paid' : 'reference_submitted';
}
/** Who confirmed a form payment, for the admin list. */
export function paymentCheckLabel(provider: string | null | undefined, status: string): string {
  if (status === 'paid') return provider === ZOHO_AUTO_PROVIDER ? 'Auto · Zoho' : 'Manual check';
  if (status === 'failed') return 'Manual check';
  return 'Waiting for manual check';
}
