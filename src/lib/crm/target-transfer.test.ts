import { describe, expect, it } from 'vitest';
import { nextRoleOf, splitEqually, transferProblem } from './target-transfer';

describe('target transfers', () => {
  it('goes exactly one level down: SSM→SM→ASM→BDM→BDE→JBDE', () => {
    expect(nextRoleOf('SM')).toBe('ASM');
    expect(nextRoleOf('ASM')).toBe('BDM');
    expect(nextRoleOf('BDM')).toBe('BDE');
    expect(nextRoleOf('BDE')).toBe('JBDE');
    expect(nextRoleOf('JBDE')).toBeNull();
  });
  it('SM with ₹20 lakh and 4 ASMs → ₹5 lakh each', () => {
    expect(splitEqually(2000000, 4)).toEqual([500000, 500000, 500000, 500000]);
  });
  it('uneven split keeps the exact total', () => {
    const s = splitEqually(100001, 3);
    expect(s.reduce((n, a) => n + a, 0)).toBe(100001);
  });
  it('cannot pass on more than your own remaining target', () => {
    expect(transferProblem([600000, 500000], 1000000)).toMatch(/at most/);
    expect(transferProblem([500000, 500000], 1000000)).toBeNull();
  });
});
