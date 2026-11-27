import { createFileRoute } from '@tanstack/react-router';
import { parseZohoPayment, sameKey } from '@/lib/payments/zoho-billing';

/** Zoho Checkout / Billing webhook (Settings → Automation → Webhooks, event "Payment received").
 * Add the custom header X-Webhook-Key with the saved key (or ?key=). Stores the payment so the form can fill its IDs. */
async function receive({ request }: { request: Request }) {
  const expected = process.env['ZOHO_BILLING_WEBHOOK_KEY'] ?? '';
  const given = request.headers.get('x-webhook-key') ?? new URL(request.url).searchParams.get('key') ?? '';
  if (!expected) return Response.json({ ok: false, error: 'Webhook key is not set up' }, { status: 503 });
  if (!sameKey(given, expected)) return Response.json({ ok: false }, { status: 401 });
  const raw = await request.text();
  if (raw.length > 256_000) return Response.json({ ok: false, error: 'Body too large' }, { status: 413 });
  let body: unknown;
  try { body = raw.trim().startsWith('{') ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw)); }
  catch { return Response.json({ ok: false, error: 'Unreadable body' }, { status: 400 }); }
  if (body && typeof body === 'object' && typeof (body as { JSONString?: unknown }).JSONString === 'string') {
    try { body = JSON.parse((body as { JSONString: string }).JSONString); } catch { /* keep the form body */ }
  }
  const p = parseZohoPayment(body);
  if (!p) return Response.json({ ok: true, skipped: 'not a payment' });
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { error } = await supabaseAdmin.from('zoho_payment_events' as never).upsert({
    payment_id: p.paymentId, reference: p.reference, utr: p.utr, amount_paise: p.amountPaise, email: p.email, phone: p.phone, payer_name: p.name, paid_at: p.paidAt,
    payload: { event_type: (body as { event_type?: unknown }).event_type ?? null, amount: p.amountPaise / 100 },
  } as never, { onConflict: 'payment_id', ignoreDuplicates: true });
  if (error) { console.error('zoho_payment_events', error.code, error.message); return Response.json({ ok: false }, { status: 503 }); }
  return Response.json({ ok: true });
}

export const Route = createFileRoute('/api/public/payments/zoho-billing')({
  staticData: { sitemap: false }, server: { handlers: { POST: receive } },
});
