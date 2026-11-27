import { describe, expect, it } from 'vitest';
import { advisorQuestionProblem, canAskSalaryAdvisor, salaryRuleChanges } from './salary-access';

describe('salary rules advisor access', () => {
  it('only Admin and HR staff may ask', () => {
    expect(canAskSalaryAdvisor({ admin: true, hr: false })).toBe(true);
    expect(canAskSalaryAdvisor({ admin: false, hr: true })).toBe(true);
    expect(canAskSalaryAdvisor({ admin: false, hr: false })).toBe(false);
  });
  it('rejects empty and over-long questions', () => {
    expect(advisorQuestionProblem(' ')).not.toBeNull();
    expect(advisorQuestionProblem('x'.repeat(501))).not.toBeNull();
    expect(advisorQuestionProblem('Can volunteers see them?')).toBeNull();
  });
});

describe('salary rules change history', () => {
  it('lists only changed fields with old and new values', () => {
    const c = salaryRuleChanges({ working_days: 22, target_multiple: 23.75 }, { working_days: 24, target_multiple: 23.75 });
    expect(c).toEqual([{ field: 'working_days', label: 'Working days', from: '22', to: '24' }]);
  });
  it('reports incentive minimum changes per role', () => {
    const c = salaryRuleChanges({ gates: { BDE: { team: null, individual: 20 } } }, { gates: { BDE: { team: null, individual: 25 } } });
    expect(c.map(x => x.field)).toEqual(['gates.BDE']);
  });
});
