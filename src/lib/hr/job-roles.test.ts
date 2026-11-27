import { describe, expect, it } from 'vitest';
import { changeDirection, managerRoleFor, needsAdminApproval, roleOptions } from './job-roles';

describe('job role promotion and demotion', () => {
  it('BDE to BDM and BDM to ASM are promotions', () => {
    expect(changeDirection('sales', 'BDE', 'BDM')).toBe('promotion');
    expect(changeDirection('sales', 'BDM', 'ASM')).toBe('promotion');
  });
  it('Support executive to manager is a promotion; manager to executive is a demotion', () => {
    expect(changeDirection('department', 'executive', 'manager')).toBe('promotion');
    expect(changeDirection('department', 'manager', 'executive')).toBe('demotion');
  });
  it('the same role is not a change', () => {
    expect(changeDirection('sales', 'BDM', 'BDM')).toBeNull();
    expect(roleOptions('sales', 'BDM').map(o => o.role)).not.toContain('BDM');
  });
  it('a promoted BDM (now ASM) must report to an SM; SSM reports to Admin', () => {
    expect(managerRoleFor('ASM')).toBe('SM');
    expect(managerRoleFor('BDE')).toBe('BDM');
    expect(managerRoleFor('SSM')).toBeNull();
  });
  it('HR changes need Admin approval, Admin changes do not', () => {
    expect(needsAdminApproval(false)).toBe(true);
    expect(needsAdminApproval(true)).toBe(false);
  });
});
