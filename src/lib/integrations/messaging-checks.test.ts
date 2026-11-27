import { describe, expect, it } from 'vitest';
import { activeWhatsApp, emailUsable, maskRecipient, messagingChecks, readyToSend, testRecipientProblem, type SavedConnection } from './messaging-checks';

const meta: SavedConnection = { config: { phone_number_id: '123456789012', template_name: 'registration_welcome', template_language: 'en' }, secretKeys: ['access_token', 'app_secret', 'verify_token'], enabled: true, status: 'connected', lastError: '' };
const waha: SavedConnection = { config: { base_url: 'https://wa.example.com', session: 'default' }, secretKeys: ['api_key'], enabled: true, status: 'connected', lastError: '' };
const zoho: SavedConnection = { config: { data_center: 'in', from_address: 'info@example.com' }, secretKeys: ['client_id', 'client_secret', 'refresh_token'], enabled: true, status: 'connected', lastError: '' };

describe('messaging setup checks', () => {
  it('a fully set up Meta, WAHA and Zoho connection passes every check', () => {
    expect(readyToSend('whatsapp_cloud', meta)).toBe(true);
    expect(readyToSend('whatsapp_waha', waha)).toBe(true);
    expect(readyToSend('zoho_mail', zoho)).toBe(true);
  });
  it('nothing saved fails the "Details saved" check', () => {
    expect(messagingChecks('zoho_mail', null).find(c => c.key === 'saved')?.ok).toBe(false);
  });
  it('a template name with capitals or spaces fails', () => {
    const bad = { ...meta!, config: { ...meta!.config, template_name: 'Registration Welcome' } };
    expect(messagingChecks('whatsapp_cloud', bad).find(c => c.key === 'template_name')?.ok).toBe(false);
  });
  it('a WAHA address without https fails', () => {
    const bad = { ...waha!, config: { base_url: 'http://wa.example.com' } };
    expect(messagingChecks('whatsapp_waha', bad).find(c => c.key === 'base_url')?.ok).toBe(false);
  });
  it('a failed last test shows the saved error as the hint', () => {
    const bad = { ...zoho!, status: 'error', lastError: 'Zoho Mail [401]' };
    expect(messagingChecks('zoho_mail', bad).find(c => c.key === 'test')).toMatchObject({ ok: false, hint: 'Zoho Mail [401]' });
  });
});

describe('which WhatsApp connection sends', () => {
  it('Meta first when both are usable', () => expect(activeWhatsApp(meta, waha)).toBe('whatsapp_cloud'));
  it('WAHA when Meta is switched off', () => expect(activeWhatsApp({ ...meta!, enabled: false }, waha)).toBe('whatsapp_waha'));
  it('none when both are disconnected', () => expect(activeWhatsApp({ ...meta!, status: 'disconnected' }, { ...waha!, status: 'disconnected' })).toBeNull());
  it('email is not usable without a refresh token', () => expect(emailUsable({ ...zoho!, secretKeys: ['client_id', 'client_secret'] })).toBe(false));
});

describe('test recipient', () => {
  it('accepts a 10-digit Indian mobile and rejects a short number', () => {
    expect(testRecipientProblem('whatsapp', '98765 43210')).toBeNull();
    expect(testRecipientProblem('whatsapp', '12345')).not.toBeNull();
  });
  it('rejects a bad email', () => expect(testRecipientProblem('email', 'not-an-email')).not.toBeNull());
  it('masks numbers and emails in the history', () => {
    expect(maskRecipient('+91 98765 43210')).toBe('•••••3210');
    expect(maskRecipient('harsh@example.com')).toBe('ha•••@example.com');
  });
});
