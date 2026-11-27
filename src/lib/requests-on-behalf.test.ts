import { describe, expect, it } from 'vitest';
import { allowedOnBehalfType, canRaiseOnBehalf, onBehalfManager } from './requests';

describe('requests on behalf of juniors', () => {
  it('BDM can raise for a junior', () => expect(canRaiseOnBehalf('BDM')).toBe(true));
  it('ASM can raise for a junior', () => expect(canRaiseOnBehalf('ASM')).toBe(true));
  it('SM can raise for a junior', () => expect(canRaiseOnBehalf('SM')).toBe(true));
  it('SSM can raise for a junior', () => expect(canRaiseOnBehalf('SSM')).toBe(true));
  it('BDE cannot raise for others', () => expect(canRaiseOnBehalf('BDE')).toBe(false));
  it('JBDE cannot raise for others', () => expect(canRaiseOnBehalf('JBDE')).toBe(false));
  it('leave can be raised for a junior', () => expect(allowedOnBehalfType('leave')).toBe(true));
  it('resignation stays personal', () => expect(allowedOnBehalfType('resignation')).toBe(false));
  it('complaint stays personal', () => expect(allowedOnBehalfType('complaint')).toBe(false));
  it('a direct manager who raises does not approve it; their own manager does', () => expect(onBehalfManager('bdm1', 'bdm1', 'asm1')).toBe('asm1'));
  it('a senior who raises leaves approval with the junior’s own manager', () => expect(onBehalfManager('bdm1', 'ssm1', 'admin')).toBe('bdm1'));
});
