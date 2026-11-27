import { useState } from 'react';
import { companyMonthlyTarget, dayThresholds, isSalesRole, readSalaryRules } from '@/lib/crm/salary-target';

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** Monthly salary typed while adding an employee; the daily salary and targets are worked out live from the admin's salary rules. */
export function MemberSalaryField({ role, rawRules, className = '', showFormula = false }: { role: string; rawRules: Record<string, unknown> | null | undefined; className?: string; showFormula?: boolean }) {
  const [value, setValue] = useState('');
  const rules = readSalaryRules(rawRules);
  const monthly = Number(value) || 0;
  const sales = isSalesRole(role);
  const t = dayThresholds(monthly, rules);
  return <div className={`rounded-lg border border-border bg-muted/40 p-3 ${className}`}>
    <label className="block text-sm font-semibold">Monthly salary (₹){sales ? '' : ' — optional'}
      <input name="monthlySalary" type="number" min="0" step="1" required={sales} value={value} onChange={e => setValue(e.target.value)} placeholder="e.g. 40000"
        className="mt-1 h-10 w-full rounded-md border border-border bg-background px-3 text-sm" />
    </label>
    {monthly > 0 ? <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
      <div><dt className="text-muted-foreground">Daily salary</dt><dd className="font-semibold tabular-nums">{inr(t.dailySalary)}</dd>{showFormula && <dd className="text-muted-foreground">÷ {rules.working_days} days</dd>}</div>
      {sales && <>
        <div><dt className="text-muted-foreground">Monthly target</dt><dd className="font-semibold tabular-nums">{inr(companyMonthlyTarget(monthly, rules))}</dd>{showFormula && <dd className="text-muted-foreground">{rules.target_multiple}× salary</dd>}</div>
        <div><dt className="text-muted-foreground">Full day at</dt><dd className="font-semibold tabular-nums">{inr(t.fullDay)}</dd></div>
        <div><dt className="text-muted-foreground">Half day at</dt><dd className="font-semibold tabular-nums">{inr(t.halfDay)}</dd></div>
      </>}
    </dl> : <p className="mt-2 text-xs text-muted-foreground">{sales ? 'Required for sales staff. Daily salary, targets and attendance are worked out from it automatically.' : 'Leave blank to keep the current salary.'}</p>}
  </div>;
}
