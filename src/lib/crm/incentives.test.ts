import { describe, expect, it } from 'vitest';
import { calculateIncentive, collectionTotals, seniorIncentive, incentivePlanSchema, unassignedTotals, volunteerTotals } from './incentives';

const plan = { active: true, slabs: [{ min: 50, rate: 2, bonus: 0 }, { min: 100, rate: 5, bonus: 2000 }, { min: 80, rate: 3, bonus: 500 }] };

describe('BDE/BDM incentive', () => {
  it('pays nothing without an active admin plan', () => {
    expect(calculateIncentive({ ...plan, active: false }, 100000, 100000).incentive).toBe(0);
    expect(calculateIncentive({ active: true, slabs: [] }, 100000, 100000).status).toBe('no_plan');
  });
  it('still shows target achieved without a plan: ₹55,000 of ₹1,00,000 is 55%', () => {
    expect(calculateIncentive(null, 55000, 100000)).toMatchObject({ status: 'no_plan', achievement: 55, incentive: 0 });
  });
  it('pays nothing when no revenue target is set', () => {
    expect(calculateIncentive(plan, 100000, 0)).toMatchObject({ status: 'no_target', incentive: 0 });
  });
  it('pays nothing below the first slab and shows the gap to it', () => {
    expect(calculateIncentive(plan, 40000, 100000)).toMatchObject({ status: 'below_first_slab', incentive: 0, nextGap: 10000 });
  });
  it('uses the highest slab reached: 85% of target earns 3% + ₹500', () => {
    expect(calculateIncentive(plan, 85000, 100000)).toMatchObject({ status: 'earned', achievement: 85, incentive: 3050 });
  });
  it('overachievement at 120% earns the top slab: 5% + ₹2000', () => {
    expect(calculateIncentive(plan, 120000, 100000).incentive).toBe(8000);
  });
  it('rounds achievement down so 99.9% stays in the 80% slab', () => {
    expect(calculateIncentive(plan, 99900, 100000).slab?.min).toBe(80);
  });
  it('rejects two slabs with the same starting %', () => {
    expect(incentivePlanSchema.safeParse({ role: 'BDE', active: true, slabs: [{ min: 50, rate: 1, bonus: 0 }, { min: 50, rate: 2, bonus: 0 }] }).success).toBe(false);
  });
});

describe("today's collection", () => {
  const rows = [
    { owner_id: 'a', amount: 5000, status: 'verified', collected_on: '2026-11-16' },
    { owner_id: 'a', amount: '2500', status: 'unverified', collected_on: '2026-11-16' },
    { owner_id: 'a', amount: 1000, status: 'rejected', collected_on: '2026-11-16' },
    { owner_id: 'b', amount: 9000, status: 'verified', collected_on: '2026-11-15' },
  ];
  it('splits verified and unverified; only verified is collected', () => {
    expect(collectionTotals(rows, ['a'], '2026-11-16')).toEqual({ verified: 5000, unverified: 2500, rejected: 1000, collected: 5000 });
  });
  it('totals a month across the team', () => {
    expect(collectionTotals(rows, null, undefined, '2026-11').collected).toBe(14000);
  });
});

describe('volunteer revenue and BDE/BDM incentive', () => {
  const plan = { active: true, slabs: [{ min: 50, rate: 5, bonus: 0 }, { min: 100, rate: 10, bonus: 1000 }] };
  it('volunteer revenue counts toward target achievement', () => {
    expect(calculateIncentive(plan, 5000, 7000).achievement).toBe(71);
    expect(calculateIncentive(plan, 5000, 7000, 2000).achievement).toBe(100);
  });
  it('but earns 0% incentive: the amount is paid on direct collection only', () => {
    const r = calculateIncentive(plan, 5000, 7000, 2000);
    expect(r.slab?.min).toBe(100);
    expect(r.incentive).toBe(1500); // 10% of ₹5,000 direct + ₹1,000 bonus — nothing on the ₹2,000 volunteer revenue
    expect(r.volunteerRevenue).toBe(2000);
  });
  it('volunteer revenue alone never earns incentive beyond the slab bonus', () => {
    expect(calculateIncentive({ active: true, slabs: [{ min: 50, rate: 10, bonus: 0 }] }, 0, 1000, 1000).incentive).toBe(0);
  });
  it('totals volunteer revenue per employee and month', () => {
    const rows = [{ employee_id: 'e', day: '2026-11-03', revenue: '2000', forms: 1 }, { employee_id: 'x', day: '2026-11-03', revenue: 999, forms: 1 }, { employee_id: 'e', day: '2026-10-30', revenue: 50, forms: 1 }];
    expect(volunteerTotals(rows, ['e'], undefined, '2026-11')).toEqual({ revenue: 2000, forms: 1 });
  });
});

describe('verified payments on unassigned leads (company total)', () => {
  const rows = [
    { source: 'education', record_id: '1', lead_id: 'l1', lead_title: 'A', payer: 'A', reference: 'T1', amount: '499', paid_on: '2026-11-19' },
    { source: 'programme', record_id: '2', lead_id: null, lead_title: '', payer: 'B', reference: 'T2', amount: 1000, paid_on: '2026-10-30' },
  ];
  it('adds every unassigned verified payment', () => expect(unassignedTotals(rows)).toEqual({ verified: 1499, count: 2 }));
  it('filters by India day and month', () => {
    expect(unassignedTotals(rows, '2026-11-19').verified).toBe(499);
    expect(unassignedTotals(rows, undefined, '2026-10').verified).toBe(1000);
  });
  it('is zero when nothing is waiting', () => expect(unassignedTotals(null)).toEqual({ verified: 0, count: 0 }));
});

describe('senior incentive (team target + own work at BDE rate)', () => {
  const plan = { active: true, slabs: [{ min: 50, rate: 2, bonus: 0 }] };
  const bde = { active: true, slabs: [{ min: 20, rate: 5, bonus: 0 }] };
  it('team part pays only on juniors money; own work pays the BDE rate', () => {
    const r = seniorIncentive({ teamPlan: plan, bdePlan: bde, teamDirect: 1_000_000, ownDirect: 200_000, teamVolunteer: 0, ownVolunteer: 0, teamTarget: 1_500_000, ownTarget: 500_000, teamGateOk: true, ownGateOk: true });
    expect(r.teamPart).toBe(16_000); // 2% of 8,00,000 juniors' money
    expect(r.ownPart).toBe(10_000); // 5% of own 2,00,000 (40% of own target)
    expect(r.total).toBe(26_000);
  });
  it('no own collection → no BDE part', () => {
    const r = seniorIncentive({ teamPlan: plan, bdePlan: bde, teamDirect: 1_000_000, ownDirect: 0, teamVolunteer: 0, ownVolunteer: 0, teamTarget: 1_500_000, ownTarget: 500_000, teamGateOk: true, ownGateOk: true });
    expect(r.ownPart).toBe(0);
  });
});
