import { describe, expect, it } from 'vitest';
import { emailHtml, isValidEmail, mailtoUrl, underDailyLimit, welcomeEmail } from './auto';
describe('emails', () => {
  it('accepts real addresses and rejects broken ones', () => {
    expect(isValidEmail('asha@riloyd.in')).toBe(true);
    expect(isValidEmail('asha@riloyd')).toBe(false);
    expect(isValidEmail('a b@x.com')).toBe(false);
    expect(isValidEmail('')).toBe(false);
  });
  it('welcome email carries the name and reference number', () => {
    const m = welcomeEmail('Asha', 'RIL-2026-001', 'education');
    expect(m.subject).toBe('We received your scholarship application — RIL-2026-001');
    expect(m.text).toContain('Hello Asha');
    expect(m.html).toContain('<strong>RIL-2026-001</strong>');
  });
  it('typed text cannot inject HTML', () => {
    const h = emailHtml('<script>alert(1)</script> "x"');
    expect(h).not.toContain('<script>');
    expect(h).toContain('&lt;script&gt;');
  });
  it('one-tap fallback needs a valid address', () => {
    expect(mailtoUrl('bad', 's', 'b')).toBeNull();
    expect(mailtoUrl('a@b.co', 'Hi there', '*Bold*')).toBe('mailto:a%40b.co?subject=Hi%20there&body=Bold');
  });
  it('each person can send at most 100 emails a day from the company mailbox', () => {
    expect(underDailyLimit(99)).toBe(true);
    expect(underDailyLimit(100)).toBe(false);
  });
});
