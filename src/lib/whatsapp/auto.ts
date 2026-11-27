// Browser-safe rules for the automatic WhatsApp welcome sent when a new form / registration arrives (tested).
import { normalizeWhatsAppNumber } from '@/lib/share/whatsapp-chat';

export const sourceLabels: Record<string, string> = {
  enquiry: 'enquiry', registration: 'registration', education: 'scholarship application', foundation: 'foundation application',
  young_innovators: 'Young Innovators registration', programme: 'programme application', meta_ads: 'enquiry',
};

/** Free-text welcome (used by the free QR-linked sender and the one-tap fallback). */
export function welcomeText(name: string, reference: string, source: string): string {
  const who = name.trim() ? ` ${name.trim()}` : '';
  const what = sourceLabels[source] ?? 'form';
  const ref = reference.trim() ? `\nYour reference number: *${reference.trim()}*` : '';
  return `Hello${who}, thank you for your ${what} with RILOYD. We have received it.${ref}\nOur team will contact you soon. You can check progress anytime at riloyd.in/track-application.`;
}

/** Meta template body: {{1}} = name, {{2}} = reference. Approved template must use exactly these two variables. */
export function metaTemplatePayload(to: string, template: string, language: string, name: string, reference: string) {
  return {
    messaging_product: 'whatsapp', to, type: 'template',
    template: { name: template, language: { code: language || 'en' }, components: [{ type: 'body', parameters: [
      { type: 'text', text: name.trim() || 'there' }, { type: 'text', text: reference.trim() || 'pending' },
    ] }] },
  };
}

export const wahaChatId = (phone: string) => { const n = normalizeWhatsAppNumber(phone); return n ? `${n}@c.us` : null; };

const rank: Record<string, number> = { pending: 0, failed: 1, accepted: 2, sent: 3, delivered: 4, read: 5 };
/** Delivery receipts can arrive out of order: never move backwards (an old "sent" must not undo "read"). Failed only replaces pending/accepted/sent. */
export function nextStatus(current: string, incoming: string): string {
  if (current === 'manual' || current === 'skipped') return current;
  if (incoming === 'failed') return ['delivered', 'read'].includes(current) ? current : 'failed';
  return (rank[incoming] ?? -1) > (rank[current] ?? -1) ? incoming : current;
}

/** Retry wait after a failed send attempt: 2, 10, 30, 120 minutes, then give up. */
export function retryDelayMinutes(attempts: number): number | null {
  return [2, 10, 30, 120][attempts - 1] ?? null;
}
