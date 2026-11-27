import { describe, expect, it } from 'vitest';
import { metaTemplatePayload, nextStatus, retryDelayMinutes, wahaChatId, welcomeText } from './auto';

describe('whatsapp auto welcome', () => {
  it('welcome carries name and reference', () => { const t = welcomeText('Asha', 'RIL-02-001', 'young_innovators'); expect(t).toContain('Hello Asha'); expect(t).toContain('RIL-02-001'); expect(t).toContain('Young Innovators'); });
  it('template has name then reference', () => expect(metaTemplatePayload('919876543210', 'welcome', 'en', 'Asha', 'R1').template.components[0]!.parameters.map(p => p.text)).toEqual(['Asha', 'R1']));
  it('WAHA chat id uses 91 number', () => expect(wahaChatId('98765 43210')).toBe('919876543210@c.us'));
  it('read is not undone by a late sent', () => expect(nextStatus('read', 'sent')).toBe('read'));
  it('delivered moves up from accepted', () => expect(nextStatus('accepted', 'delivered')).toBe('delivered'));
  it('failed does not replace delivered', () => { expect(nextStatus('delivered', 'failed')).toBe('delivered'); expect(nextStatus('sent', 'failed')).toBe('failed'); });
  it('hand-sent stays hand-sent', () => expect(nextStatus('manual', 'read')).toBe('manual'));
  it('gives up after 4 retries', () => { expect(retryDelayMinutes(1)).toBe(2); expect(retryDelayMinutes(5)).toBeNull(); });
});
