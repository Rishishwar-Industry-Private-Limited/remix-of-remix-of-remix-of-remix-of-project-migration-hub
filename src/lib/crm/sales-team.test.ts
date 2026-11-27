import { describe, expect, it } from 'vitest';
import { accessLabel, accessMatches, canAddEmployees, canUseRecruitment, isPendingMember, managerChoices, reportsTo, rolesManagerCanAdd, salesJobRoles } from './sales-team';

const m = (user_id: string, role: string, manager_id: string | null, active = true) => ({ user_id, role, manager_id, active });

describe('sales department', () => {
  it('lists the job roles Volunteer, BDE, BDM, ASM, SM, SSM', () => {
    expect(salesJobRoles.map(r => r.key)).toEqual(['volunteer', 'BDE', 'BDM', 'ASM', 'SM', 'SSM']);
  });
  it('follows the chain SSM → SM → ASM → BDM → BDE', () => {
    expect(reportsTo('SSM')).toBeNull();
    expect(reportsTo('SM')).toBe('SSM');
    expect(reportsTo('ASM')).toBe('SM');
    expect(reportsTo('BDM')).toBe('ASM');
    expect(reportsTo('BDE')).toBe('BDM');
  });
  it('lets BDM, ASM, SM and SSM add employees, but not BDE', () => {
    expect(['BDM', 'ASM', 'SM', 'SSM'].every(canAddEmployees)).toBe(true);
    expect(canAddEmployees('BDE')).toBe(false);
    expect(canAddEmployees('admin')).toBe(false);
  });
  it('a manager adds only roles below their own', () => {
    expect(rolesManagerCanAdd('BDM')).toEqual(['BDE']);
    expect(rolesManagerCanAdd('ASM')).toEqual(['BDM', 'BDE']);
    expect(rolesManagerCanAdd('SSM')).toEqual(['SM', 'ASM', 'BDM', 'BDE']);
    expect(rolesManagerCanAdd('BDE')).toEqual([]);
  });
  it('a new BDE can report only to an active BDM in the manager\'s own team', () => {
    const members = [m('asm', 'ASM', null), m('bdm1', 'BDM', 'asm'), m('bdm2', 'BDM', 'other'), m('bdm3', 'BDM', 'asm', false)];
    expect(managerChoices('BDE', 'asm', members)).toEqual(['bdm1']);
    expect(managerChoices('BDM', 'asm', members)).toEqual(['asm']);
  });
  it('recruitment portal is open to ASM, SM, SSM and admin only', () => {
    expect(['ASM', 'SM', 'SSM', 'admin'].every(canUseRecruitment)).toBe(true);
    expect(canUseRecruitment('BDM')).toBe(false);
    expect(canUseRecruitment('BDE')).toBe(false);
  });
  it('someone added by a manager is pending until verified', () => {
    expect(isPendingMember({ requested_by: 'x', verified_at: null })).toBe(true);
    expect(isPendingMember({ requested_by: 'x', verified_at: '2026-11-19' })).toBe(false);
    expect(isPendingMember({ requested_by: null, verified_at: null })).toBe(false);
  });
  it('Users & access shows and filters Sales CRM accounts', () => {
    expect(accessLabel('BDE')).toBe('Sales CRM · BDE');
    expect(accessLabel('pending:BDM')).toBe('Sales CRM · BDM (waiting for verification)');
    expect(accessLabel('hr:manager')).toBe('HR · Manager');
    expect(accessMatches(['SSM'], 'sales')).toBe(true);
    expect(accessMatches(['hr:executive'], 'sales')).toBe(false);
    expect(accessMatches(['pending:BDE'], 'pending')).toBe(true);
    expect(accessMatches([], 'none')).toBe(true);
  });
});
