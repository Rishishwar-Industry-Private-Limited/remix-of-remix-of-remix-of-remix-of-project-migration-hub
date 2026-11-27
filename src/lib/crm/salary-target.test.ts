import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SALARY_RULES as R, achievedPercent, canSetStipend, companyMonthlyTarget, dailySalary, dayStatus, dayThresholds,
  belowSalaryTarget, effectiveTarget, incentiveGate, roundTarget, managerMinimum, monthAttendance, readSalaryRules, salaryForMonth, stipendProblem, volunteerMinTarget,
} from './salary-target';

describe('salary-based target (owner example: BDE ₹40,000, 22 working days)', () => {
  it('daily salary = 40000 ÷ 22', () => expect(dailySalary(40000)).toBe(1818.18));
  it('monthly target = 23.75 × salary', () => expect(companyMonthlyTarget(40000)).toBe(950000));
  it('full day needs the lower of 12.5% of daily target and 2.5 × daily salary', () => {
    const t = dayThresholds(40000);
    expect(t.dailyTarget).toBe(43181.82);
    // 12.5% of 43,181.82 = 5,397.73; 2.5 × 1,818.18 = 4,545.45 → the lower one
    expect(t.fullDay).toBe(4545.45);
    expect(t.halfDay).toBe(1818.18);
  });
  it('full day / half day / absent from verified collection', () => {
    const t = dayThresholds(40000);
    expect(dayStatus(4545.45, t)).toBe('present');
    expect(dayStatus(2000, t)).toBe('half_day');
    expect(dayStatus(1818.18, t)).toBe('half_day');
    expect(dayStatus(1800, t)).toBe('absent');
    expect(dayStatus(0, t)).toBe('absent');
  });
  it('the 12.5% rule wins when it is lower (smaller target multiple)', () => {
    const t = dayThresholds(40000, { ...R, target_multiple: 10 });
    expect(t.fullDay).toBe(2272.73); // 12.5% of 18,181.82
  });
  it('no salary on record → no automatic status', () => expect(dayStatus(5000, dayThresholds(0))).toBeNull());
});

describe('month total', () => {
  it('half days count 0.5 and paid days stop at the working days', () => {
    const m = monthAttendance(['present', 'present', 'half_day', 'absent', null]);
    expect(m.earned).toBe(2.5);
    expect(monthAttendance(Array(26).fill('present')).paidDays).toBe(22);
  });
  it('salary = daily salary × earned days', () => {
    expect(salaryForMonth(40000, 11).pay).toBe(19999.98);
    expect(salaryForMonth(40000, 30).paidDays).toBe(22);
  });
});

describe('targets and incentive gates', () => {
  it('the month target row wins (also after a senior transfers part of it away); no row → salary target', () => {
    expect(effectiveTarget(950000, 1200000)).toBe(1200000);
    expect(effectiveTarget(950000, 500000)).toBe(500000);
    expect(effectiveTarget(950000, null)).toBe(950000);
  });
  it('salary targets are round figures, rounded up to the next ₹10,000', () => {
    expect(companyMonthlyTarget(18000)).toBe(430000);
    expect(roundTarget(950000)).toBe(950000);
  });
  it('warns when a target is lowered below the salary figure', () => {
    expect(belowSalaryTarget(400000, 430000)).toBe(true);
    expect(belowSalaryTarget(430000, 430000)).toBe(false);
  });
  it('BDE needs 20% individual', () => {
    expect(incentiveGate('BDE', 19.9, 0).eligible).toBe(false);
    expect(incentiveGate('BDE', 20, 0).eligible).toBe(true);
  });
  it.each([['BDM', 52.5, 30], ['ASM', 65.5, 45], ['SM', 75, 50], ['SSM', 85, 60]] as const)('%s needs team %s%% and individual %s%%', (role, team, ind) => {
    expect(incentiveGate(role, ind, team).eligible).toBe(true);
    expect(incentiveGate(role, ind - 0.1, team).eligible).toBe(false);
    expect(incentiveGate(role, ind, team - 0.1).eligible).toBe(false);
  });
  it('managers must reach 52.5% of the team target; BDE has no team minimum', () => {
    expect(managerMinimum('BDM', 52.5)?.met).toBe(true);
    expect(managerMinimum('SSM', 52.4)?.met).toBe(false);
    expect(managerMinimum('BDE', 0)).toBeNull();
  });
  it('achievement % rounds down to one decimal', () => expect(achievedPercent(523_999, 1_000_000)).toBe(52.3));
});

describe('volunteer stipend', () => {
  it('up to ₹10,000 with a target of at least 10 × stipend', () => {
    expect(volunteerMinTarget(8000)).toBe(80000);
    expect(stipendProblem(10000, 100000)).toBeNull();
    expect(stipendProblem(10001, 200000)).toMatch(/at most/);
    expect(stipendProblem(5000, 49999)).toMatch(/at least 10/);
  });
  it('only BDM and seniors (or admin) can set it', () => {
    for (const r of ['admin', 'BDM', 'ASM', 'SM', 'SSM']) expect(canSetStipend(r)).toBe(true);
    for (const r of ['BDE', 'JBDE', 'support', null]) expect(canSetStipend(r)).toBe(false);
  });
});

describe('rules from the database', () => {
  it('missing or broken values fall back to the defaults', () => {
    const r = readSalaryRules({ working_days: 0, target_multiple: 'x', gates: { BDM: { team: 60, individual: 500 } } });
    expect(r.working_days).toBe(22);
    expect(r.target_multiple).toBe(23.75);
    expect(r.gates.BDM).toEqual({ team: 60, individual: 30 });
    expect(r.gates.BDE.team).toBeNull();
  });
});

describe('dashboard limits from daily salary', () => {
  it('match the limits from the monthly salary', async () => {
    const { thresholdsFrom } = await import('./salary-target');
    expect(thresholdsFrom(1818.18, 950000)).toEqual(dayThresholds(40000));
  });
});

describe('salary entered while adding an employee', () => {
  it('a new sales employee (BDE) must get a monthly salary', async () => {
    const { newEmployeeSalaryProblem } = await import('./salary-target');
    expect(newEmployeeSalaryProblem('BDE', undefined, false)).toBe('Enter the monthly salary for this sales employee.');
    expect(newEmployeeSalaryProblem('BDE', 40000, false)).toBeNull();
  });
  it('a later save may leave the salary blank when one is already set', async () => {
    const { newEmployeeSalaryProblem } = await import('./salary-target');
    expect(newEmployeeSalaryProblem('BDM', undefined, true)).toBeNull();
  });
  it('support staff salary is optional', async () => {
    const { newEmployeeSalaryProblem } = await import('./salary-target');
    expect(newEmployeeSalaryProblem('support', undefined, false)).toBeNull();
  });
  it('₹40,000 a month gives ₹1,818.18 a day over 22 working days', async () => {
    const { dailySalary } = await import('./salary-target');
    expect(dailySalary(40000)).toBe(1818.18);
  });
});
