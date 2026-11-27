// Server-only: one WhatsApp message to a staff number through Admin → Integrations (Meta template first, else free WAHA text).
// Meta needs approved templates: `otp_template_name` (Authentication, code in body + copy button) and `report_template_name` (one body variable).
import { wahaChatId } from './auto';
import { normalizeWhatsAppNumber } from '@/lib/share/whatsapp-chat';

const GRAPH = 'https://graph.facebook.com/v21.0';
type Kind = { kind: 'code'; code: string } | { kind: 'report'; summary: string };
const oneLine = (s: string) => s.replace(/\s*\n+\s*/g, ' · ').replace(/\s{4,}/g, ' ').slice(0, 1000);

export async function whatsappSenderReady() {
  const { integrationCredentials } = await import('@/lib/integrations/store.server');
  const meta = await integrationCredentials('whatsapp_cloud').catch(() => null);
  if (meta?.['access_token'] && meta['phone_number_id'] && meta['otp_template_name']) return true;
  const waha = await integrationCredentials('whatsapp_waha').catch(() => null);
  return Boolean(waha?.['base_url'] && waha['api_key']);
}

export async function sendStaffWhatsApp(phone: string, text: string, k: Kind): Promise<{ ok: true; id: string | null } | { ok: false; error: string }> {
  const { integrationCredentials } = await import('@/lib/integrations/store.server');
  const meta = await integrationCredentials('whatsapp_cloud').catch(() => null);
  const template = k.kind === 'code' ? meta?.['otp_template_name'] : meta?.['report_template_name'];
  if (meta?.['access_token'] && meta['phone_number_id'] && template) {
    const to = normalizeWhatsAppNumber(phone); if (!to) return { ok: false, error: 'Invalid mobile number' };
    const lang = { code: meta['template_language'] || 'en' };
    const components = k.kind === 'code'
      ? [{ type: 'body', parameters: [{ type: 'text', text: k.code }] }, { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: k.code }] }]
      : [{ type: 'body', parameters: [{ type: 'text', text: oneLine(k.summary) }] }];
    const res = await fetch(`${GRAPH}/${encodeURIComponent(meta['phone_number_id'])}/messages`, {
      method: 'POST', headers: { Authorization: `Bearer ${meta['access_token']}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'template', template: { name: template, language: lang, components } }),
    });
    const body = await res.text();
    if (!res.ok) return { ok: false, error: `Meta [${res.status}]: ${body.slice(0, 300)}` };
    try { return { ok: true, id: (JSON.parse(body) as { messages?: { id?: string }[] }).messages?.[0]?.id ?? null }; } catch { return { ok: true, id: null }; }
  }
  const waha = await integrationCredentials('whatsapp_waha').catch(() => null);
  if (waha?.['base_url'] && waha['api_key']) {
    const chatId = wahaChatId(phone); if (!chatId) return { ok: false, error: 'Invalid mobile number' };
    const res = await fetch(`${waha['base_url'].replace(/\/+$/, '')}/api/sendText`, {
      method: 'POST', headers: { 'X-Api-Key': waha['api_key'], 'Content-Type': 'application/json' },
      body: JSON.stringify({ session: waha['session'] || 'default', chatId, text }),
    });
    const body = await res.text();
    if (!res.ok) return { ok: false, error: `WAHA [${res.status}]: ${body.slice(0, 300)}` };
    return { ok: true, id: null };
  }
  return { ok: false, error: 'WhatsApp is not connected in Admin → Integrations.' };
}
