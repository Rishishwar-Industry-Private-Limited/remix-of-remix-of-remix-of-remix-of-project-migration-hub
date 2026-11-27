// Server-only: stored Zoho Checkout / Billing payments (written by the webhook) and their one-time use on a form.
import { matchZohoPayment, type StoredZohoPayment } from './zoho-billing';

export const zohoConfigured = () => Boolean(process.env['ZOHO_BILLING_WEBHOOK_KEY']);
const missing = (e: { code?: string } | null) => !!e && ['42P01', 'PGRST205'].includes(e.code ?? '');

/** Latest unclaimed payment for this payer and amount, or null. */
export async function lookupZohoPayment(payer: { email: string; phone: string; amountPaise: number }) {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const since = new Date(Date.now() - 6 * 3600e3).toISOString();
  const { data, error } = await supabaseAdmin.from('zoho_payment_events' as never).select('payment_id, reference, utr, amount_paise, email, phone, received_at, claimed_at')
    .eq('amount_paise', payer.amountPaise).is('claimed_at', null).gte('received_at', since).order('received_at', { ascending: false }).limit(50);
  if (missing(error)) return null;
  if (error) throw new Error('Payment lookup is unavailable right now.');
  const rows = ((data ?? []) as unknown as (StoredZohoPayment & { reference: string; claimed_at: string | null })[]).map(r => ({ ...r, claimed: Boolean(r.claimed_at) }));
  const hit = matchZohoPayment(rows, payer) as (StoredZohoPayment & { reference: string }) | null;
  return hit ? { paymentId: hit.payment_id, reference: hit.reference || hit.payment_id, utr: hit.utr } : null;
}

/** Marks the payment used for a form; false when it was already used or does not match. */
export async function claimZohoPayment(reference: string, payer: { email: string; phone: string; amountPaise: number }, forWhat: string) {
  const hit = await lookupZohoPayment(payer);
  if (!hit || (hit.reference !== reference && hit.paymentId !== reference)) return null;
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data, error } = await supabaseAdmin.from('zoho_payment_events' as never).update({ claimed_at: new Date().toISOString(), claimed_for: forWhat.slice(0, 120) } as never)
    .eq('payment_id', hit.paymentId).is('claimed_at', null).select('payment_id');
  if (error) throw new Error('Payment could not be confirmed right now.');
  return (data as unknown[] | null)?.length ? hit : null;
}
