import { describe, expect, it } from 'vitest';
import { parseInvestmentAmount } from './investment-amount';

describe('investor account investment intent', () => {
  it('requires an investment amount when creating an investor account', () => {
    expect(parseInvestmentAmount('investor', '2500000')).toBe(2500000);
    expect(parseInvestmentAmount('investor', '2500000.50')).toBe(2500000.5);
    for (const value of ['', null, undefined, '0', '-1', 'abc', 'Infinity', '1.234']) {
      expect(() => parseInvestmentAmount('investor', value)).toThrow();
    }
  });
  it('does not require or retain investment intent for other account types', () => {
    for (const type of ['startup', 'mentor', 'volunteer', 'candidate', 'institute'] as const) {
      expect(parseInvestmentAmount(type, undefined)).toBeNull();
      expect(parseInvestmentAmount(type, '2500000')).toBeNull();
    }
  });
});