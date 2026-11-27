// Browser-safe setup checks for the WhatsApp and email connections shown in Admin → Integrations (tested).
import { isValidEmail } from '@/lib/email/auto';
import { normalizeWhatsAppNumber } from '@/lib/share/whatsapp-chat';

export type MessagingProvider = 'whatsapp_cloud' | 'whatsapp_waha' | 'zoho_mail';
export const MESSAGING_PROVIDERS: MessagingProvider[] = ['whatsapp_cloud', 'whatsapp_waha', 'zoho_mail'];
export type SetupCheck = { key: string; label: string; ok: boolean; hint: string };
/** What the server knows about one saved connection — key NAMES only, never key values. */
export type SavedConnection = { config: Record<string, string>; secretKeys: string[]; enabled: boolean; status: string; lastError: string } | null;

/** Reference number used in every test message, so nobody mistakes it for a real form. */
export const TEST_REFERENCE = 'TEST-0000';
export const TEST_NAME = 'Admin test';

const filled = (s: SavedConnection, k: string) => !!s?.config[k]?.trim();
const saved = (s: SavedConnection, k: string) => !!s?.secretKeys.includes(k);

function common(s: SavedConnection): SetupCheck[] {
  return [
    { key: 'saved', label: 'Details saved', ok: !!s && s.status !== 'disconnected', hint: 'Press Configure and save the details.' },
    { key: 'enabled', label: 'Switched on', ok: !!s && s.enabled, hint: 'Press Enable — while it is off nothing is sent.' },
  ];
}
function lastTest(s: SavedConnection): SetupCheck {
  return { key: 'test', label: 'Last connection test passed', ok: s?.status === 'connected', hint: s?.lastError || 'Press Test connection.' };
}

/** Every check for one connection, in the order an admin should fix them. */
export function messagingChecks(provider: MessagingProvider, s: SavedConnection): SetupCheck[] {
  if (provider === 'whatsapp_cloud') {
    const lang = s?.config['template_language']?.trim() ?? '';
    const tpl = s?.config['template_name']?.trim() ?? '';
    return [...common(s),
      { key: 'phone_number_id', label: 'Phone number ID', ok: /^\d{6,20}$/.test(s?.config['phone_number_id']?.trim() ?? ''), hint: 'Digits only, from Meta for Developers → WhatsApp → API setup.' },
      { key: 'template_name', label: 'Approved template name', ok: /^[a-z0-9_]{1,512}$/.test(tpl), hint: 'Lower-case letters, numbers and _ only, exactly as approved in WhatsApp Manager.' },
      { key: 'template_language', label: 'Template language code', ok: /^[a-z]{2,3}(_[A-Z]{2})?$/.test(lang), hint: 'For example en, en_US or hi — the same language the template was approved in.' },
      { key: 'access_token', label: 'Access token saved', ok: saved(s, 'access_token'), hint: 'Paste a permanent System-user token.' },
      { key: 'app_secret', label: 'App secret saved (delivery ticks)', ok: saved(s, 'app_secret'), hint: 'Needed to trust delivery ticks coming back from Meta.' },
      { key: 'verify_token', label: 'Webhook verify token saved', ok: saved(s, 'verify_token'), hint: 'Use the same text in Meta for Developers → WhatsApp → Configuration.' },
      lastTest(s)];
  }
  if (provider === 'whatsapp_waha') {
    return [...common(s),
      { key: 'base_url', label: 'Server address starts with https://', ok: /^https:\/\/[^\s/]+/.test(s?.config['base_url']?.trim() ?? ''), hint: 'For example https://wa.yourdomain.com' },
      { key: 'api_key', label: 'WAHA API key saved', ok: saved(s, 'api_key'), hint: 'The same WHATSAPP_API_KEY set in WAHA.' },
      lastTest(s)];
  }
  return [...common(s),
    { key: 'data_center', label: 'Zoho data centre chosen', ok: ['in', 'com', 'eu'].includes(s?.config['data_center'] ?? ''), hint: 'India, Global or Europe — where the Zoho account was made.' },
    { key: 'from_address', label: 'Send-from address is a valid email', ok: filled(s, 'from_address') && isValidEmail(s!.config['from_address']!), hint: 'For example info@yourdomain.com' },
    { key: 'client_id', label: 'Client ID saved', ok: saved(s, 'client_id'), hint: 'From api-console.zoho.in → Self Client.' },
    { key: 'client_secret', label: 'Client secret saved', ok: saved(s, 'client_secret'), hint: 'From the same Self Client.' },
    { key: 'refresh_token', label: 'Refresh token saved', ok: saved(s, 'refresh_token'), hint: 'Scopes ZohoMail.messages.CREATE,ZohoMail.accounts.READ' },
    lastTest(s)];
}

/** Ready only when every check passes. */
export const readyToSend = (provider: MessagingProvider, s: SavedConnection) => messagingChecks(provider, s).every(c => c.ok);

/** Usable for sending right now (the same rule the automatic sender uses: switched on, not disconnected, required keys present). */
function usable(provider: MessagingProvider, s: SavedConnection) {
  if (!s || !s.enabled || s.status === 'disconnected') return false;
  if (provider === 'whatsapp_cloud') return saved(s, 'access_token') && filled(s, 'phone_number_id') && filled(s, 'template_name');
  if (provider === 'whatsapp_waha') return filled(s, 'base_url') && saved(s, 'api_key');
  return saved(s, 'client_id') && saved(s, 'client_secret') && saved(s, 'refresh_token');
}

/** Which WhatsApp connection sends: the official Meta one first, else the free QR one, else none. */
export function activeWhatsApp(meta: SavedConnection, waha: SavedConnection): 'whatsapp_cloud' | 'whatsapp_waha' | null {
  if (usable('whatsapp_cloud', meta)) return 'whatsapp_cloud';
  if (usable('whatsapp_waha', waha)) return 'whatsapp_waha';
  return null;
}
export const emailUsable = (s: SavedConnection) => usable('zoho_mail', s);

/** Problem with the test recipient, or null when it is fine. */
export function testRecipientProblem(channel: 'whatsapp' | 'email', to: string): string | null {
  if (channel === 'email') return isValidEmail(to) ? null : 'Enter a valid email address.';
  return normalizeWhatsAppNumber(to) ? null : 'Enter a valid mobile number with country code, for example +91 98765 43210.';
}

/** Recipient shown in the history: never the full number or address. */
export function maskRecipient(to: string): string {
  const t = to.trim();
  if (t.includes('@')) { const [u = '', d = ''] = t.split('@'); return `${u.slice(0, 2)}•••@${d}`; }
  const digits = t.replace(/\D/g, '');
  return digits.length <= 4 ? '••••' : `•••••${digits.slice(-4)}`;
}
