// Browser-safe email rules (tested): address check, welcome email for new forms, staff templates, mailto fallback, plain text → safe HTML.
import { sourceLabels } from '@/lib/whatsapp/auto';
import type { WaFields, WaTemplateKey } from '@/lib/share/whatsapp-chat';
import { renderTemplate, type MsgLang } from '@/lib/messages/templates';

export { retryDelayMinutes } from '@/lib/whatsapp/auto';

export function isValidEmail(v: string): boolean {
  const s = (v ?? '').trim();
  return s.length <= 254 && /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/i.test(s);
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Plain text (as typed by staff) → escaped HTML email body with RILOYD footer. Links become clickable; nothing typed can inject markup. */
export function emailHtml(text: string): string {
  const body = esc(text.trim()).replace(/\*(.+?)\*/g, '<strong>$1</strong>').replace(/https:\/\/[^\s<]+/g, u => `<a href="${u}" style="color:#1d4ed8">${u}</a>`).replace(/\n/g, '<br>');
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#1f2937;max-width:560px">${body}<p style="margin-top:24px;font-size:12px;color:#6b7280">RILOYD · riloyd.in</p></div>`;
}

/** Welcome email for every new form / registration (same words as the WhatsApp welcome). */
export function welcomeEmail(name: string, reference: string, source: string) {
  const who = name.trim() ? ` ${name.trim()}` : '';
  const what = sourceLabels[source] ?? 'form';
  const ref = reference.trim();
  const text = `Hello${who},\n\nThank you for your ${what} with RILOYD. We have received it.${ref ? `\nYour reference number: *${ref}*` : ''}\n\nOur team will contact you soon. You can check progress anytime at https://riloyd.in/track-application\n\nRegards,\nTeam RILOYD`;
  return { subject: ref ? `We received your ${what} — ${ref}` : `We received your ${what}`, text, html: emailHtml(text) };
}

/** Email subject and body (with sign-off) for a ready-made template, in English or Hindi. */
export function emailTemplate(key: WaTemplateKey, f: WaFields, lang: MsgLang = 'en') {
  const r = renderTemplate(key, f, lang);
  return { subject: r.subject, body: r.emailBody };
}

/** Opens the user's own mail app with the email ready (free fallback when Zoho is not connected). */
export function mailtoUrl(to: string, subject: string, body: string): string | null {
  if (!isValidEmail(to)) return null;
  return `mailto:${encodeURIComponent(to.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\*(.+?)\*/g, '$1'))}`;
}

/** Most emails one person may send from the company mailbox per day (protects the domain from looking like spam). */
export const STAFF_DAILY_EMAIL_LIMIT = 100;
export function underDailyLimit(sentToday: number) { return sentToday < STAFF_DAILY_EMAIL_LIMIT; }
