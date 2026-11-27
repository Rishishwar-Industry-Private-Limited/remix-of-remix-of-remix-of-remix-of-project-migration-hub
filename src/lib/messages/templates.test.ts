import { describe, expect, it } from 'vitest';
import { fill, metaTemplate, msgTemplates, renderTemplate } from './templates';

describe('message templates', () => {
  it('every template has English and Hindi, subject and body', () => {
    expect(msgTemplates.length).toBeGreaterThanOrEqual(25);
    for (const t of msgTemplates) for (const l of ['en', 'hi'] as const) { expect(t[l].subject.length, t.key).toBeGreaterThan(3); expect(t[l].body.length, t.key).toBeGreaterThan(20); }
  });
  it('English and Hindi use the same fields', () => {
    const f = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]))].sort();
    for (const t of msgTemplates) expect(f(t.hi.body), t.key).toEqual(f(t.en.body));
  });
  it('blank fields drop their part cleanly', () => {
    expect(renderTemplate('greeting', {}).text).toBe('Hello, greetings from RILOYD. How can we help you today?');
    expect(renderTemplate('payment_reminder', { name: 'Asha', reference: 'R123' }).text).toContain('Hello Asha, your registration (Ref: R123) is waiting');
    expect(fill('Pay[[ ₹{amount}]] now', { amount: ' ' })).toBe('Pay now');
  });
  it('email body ends with the sign-off in the chosen language', () => {
    expect(renderTemplate('thank_you', { name: 'Asha' }, 'hi').emailBody).toMatch(/टीम RILOYD$/);
    expect(renderTemplate('payment_reminder', { reference: 'R1' }).subject).toBe('Payment pending — R1');
  });
  it('Meta format numbers fields in order with one sample each', () => {
    const m = metaTemplate('form_received');
    expect(m.name).toBe('riloyd_form_received');
    expect(m.body).toContain('Hello {{1}}, thank you');
    expect(m.body).toContain('*{{2}}*');
    expect(m.fields).toEqual(['name', 'reference']);
    expect(m.example).toHaveLength(2);
    for (const t of msgTemplates) { const x = metaTemplate(t.key, 'hi'); expect(x.example.length).toBe(x.fields.length); expect(x.body).not.toMatch(/\{[a-z]+\}|\[\[/); }
  });
});
