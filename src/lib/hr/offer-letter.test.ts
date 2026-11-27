import { describe, expect, it } from 'vitest';
import { fillOffer, rupeesInWords, salaryBreakup } from './offer-letter';

describe('offer letter salary structure', () => {
  const b = salaryBreakup(30295);
  const m = (label: string) => b.rows.find(r => r.label.startsWith(label))!.monthly;
  it('takes mobile ₹295 out of gross first, then Basic 60%', () => expect(m('Basic')).toBe(18000));
  it('HRA 10%', () => expect(m('House Rent')).toBe(3000));
  it('Special allowance 7.5%', () => expect(m('Special')).toBe(2250));
  it('Co-working / WFH desk 7.5%', () => expect(m('Co-working')).toBe(2250));
  it('Payzy card 15%', () => expect(m('Payzy')).toBe(4500));
  it('mobile is ₹295', () => expect(m('Mobile')).toBe(295));
  it('components add up to gross', () => expect(b.rows.reduce((n, r) => n + r.monthly, 0)).toBe(30295));
  it('flat ₹3,500 deduction gives net', () => expect(b.net).toBe(26795));
});

describe('letter helpers', () => {
  it('writes Indian-system words', () => expect(rupeesInWords(680000)).toBe('Six Lakh Eighty Thousand'));
  it('escapes typed values', () => expect(fillOffer('Dear {{name}}', { name: '<b>A</b>' })).toBe('Dear &lt;b&gt;A&lt;/b&gt;'));
});
