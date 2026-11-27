// Offer letter maker rules: salary breakup (owner's fixed structure), rupees in words and safe placeholder filling.
// Mobile ₹295 sits INSIDE gross; the percentages apply to (gross − 295). A flat ₹3,500 is deducted each month.
export const MOBILE = 295;
export const FLAT_DEDUCTION = 3500;
export const SALARY_PARTS = [
  { key: 'basic', label: 'Basic Salary', pct: 60 },
  { key: 'hra', label: 'House Rent Allowance (HRA)', pct: 10 },
  { key: 'special', label: 'Special / Other Allowance', pct: 7.5 },
  { key: 'cowork', label: 'Co-working / WFH Desk', pct: 7.5 },
  { key: 'payzy', label: 'Payzy Card', pct: 15 },
] as const;

export type SalaryRow = { label: string; monthly: number; annual: number };
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Monthly gross → every component (monthly + annual), gross total, deduction and net in-hand. */
export function salaryBreakup(gross: number) {
  const g = Math.max(0, Number.isFinite(gross) ? gross : 0);
  const base = Math.max(0, g - MOBILE);
  const parts: SalaryRow[] = SALARY_PARTS.map(p => { const m = r2((base * p.pct) / 100); return { label: `${p.label} (${p.pct}%)`, monthly: m, annual: r2(m * 12) }; });
  const mobile = Math.min(MOBILE, g);
  parts.push({ label: 'Mobile / Recharge', monthly: mobile, annual: mobile * 12 });
  const deduction = Math.min(FLAT_DEDUCTION, g);
  return { rows: parts, gross: g, grossAnnual: g * 12, deduction, deductionAnnual: deduction * 12, net: r2(g - deduction), netAnnual: r2((g - deduction) * 12) };
}

export const inr = (n: number, dec = 0) => n.toLocaleString('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec });

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const two = (n: number) => (n < 20 ? ONES[n]! : `${TENS[Math.floor(n / 10)]}${n % 10 ? '-' + ONES[n % 10] : ''}`);
const three = (n: number) => [n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred` : '', n % 100 ? two(n % 100) : ''].filter(Boolean).join(' ');
/** Indian-system words: 680000 → "Six Lakh Eighty Thousand". */
export function rupeesInWords(amount: number): string {
  let n = Math.floor(Math.max(0, amount));
  if (n === 0) return 'Zero';
  const crore = Math.floor(n / 1e7); n %= 1e7;
  const lakh = Math.floor(n / 1e5); n %= 1e5;
  const thousand = Math.floor(n / 1e3); n %= 1e3;
  return [crore ? `${crore >= 100 ? three(crore) : two(crore)} Crore` : '', lakh ? `${two(lakh)} Lakh` : '', thousand ? `${two(thousand)} Thousand` : '', n ? three(n) : ''].filter(Boolean).join(' ');
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** Fill {{field}} in template HTML. Typed values are escaped; `raw` values (the salary table) are trusted HTML. Empty fields show a blank line. */
export function fillOffer(html: string, values: Record<string, string>, raw: Record<string, string> = {}) {
  return html.replace(/\{\{(\w+)\}\}/g, (_, k: string) => raw[k] ?? (values[k]?.trim() ? esc(values[k]!.trim()) : '__________'));
}

export function salaryTableHtml(gross: number) {
  const b = salaryBreakup(gross);
  const row = (l: string, m: string, a: string, bold = false) => `<tr${bold ? ' class="total"' : ''}><td>${l}</td><td>${m}</td><td>${a}</td></tr>`;
  return `<table class="ctc"><thead><tr><th>Component</th><th>Monthly (₹)</th><th>Annual (₹)</th></tr></thead><tbody>${b.rows.map(x => row(esc(x.label), inr(x.monthly, 2), inr(x.annual, 2))).join('')}${row('Total Gross Monthly Salary', inr(b.gross, 2), inr(b.grossAnnual, 2), true)}${row('Health &amp; Life Cover (Deduction)', `− ${inr(b.deduction, 2)}`, `− ${inr(b.deductionAnnual, 2)}`)}${row('Net Monthly Salary (In-hand)', inr(b.net, 2), inr(b.netAnnual, 2), true)}</tbody></table>`;
}

export type OfferField = { key: string; label: string; hint?: string; default?: string; type?: 'text' | 'number' | 'date' };
export type OfferTemplate = { id: string; name: string; fields: OfferField[] };
const COMMON: OfferField[] = [
  { key: 'name', label: 'Candidate full name' },
  { key: 'letter_no', label: 'Letter number', default: 'RIPL/2026-27/' },
  { key: 'offer_no', label: 'Offer letter number', default: 'OTAL/2026-27/' },
  { key: 'date', label: 'Letter date', type: 'date' },
  { key: 'valid_until', label: 'Offer valid until', type: 'date' },
  { key: 'manager', label: 'Reporting manager', default: 'Mr. Harsh Raj Sharma' },
];
export const OFFER_TEMPLATES: OfferTemplate[] = [
  { id: 'provisional-bde', name: 'Provisional Offer Letter — BDE', fields: [...COMMON,
    { key: 'working_days', label: 'Working days', default: 'Monday to Friday' }, { key: 'working_hours', label: 'Working hours', default: '10:30 AM to 7:00 PM' },
    { key: 'employment_type', label: 'Employment type', default: 'Full-Time (WFH)' }, { key: 'monthly_target', label: 'Monthly business target (₹)', type: 'number', default: '750000' }] },
  { id: 'sales-bde', name: 'Sales Offer Letter — BDE / JBDE', fields: [...COMMON,
    { key: 'salutation', label: 'Mr. / Ms.', default: 'Mr.' }, { key: 'job_title', label: 'Job title', default: 'Business Development Executive (BDE)', hint: 'e.g. Junior Business Development Executive (JBDE)' },
    { key: 'working_days', label: 'Working days', default: 'Monday to Saturday' }, { key: 'employment_type', label: 'Employment type', default: 'Full-Time (Field Based)' }] },
  { id: 'social-media-manager', name: 'Offer Letter — Social Media Marketing Manager', fields: [...COMMON,
    { key: 'address', label: 'Candidate address (city, state – PIN)' }, { key: 'joining', label: 'Date of joining', type: 'date' },
    { key: 'incentive', label: 'Incentive at minimum KPI (₹/month)', type: 'number' }, { key: 'kpi_min', label: 'Minimum KPI score (%)', type: 'number', default: '60' },
    { key: 'incentive_extra', label: 'Extra incentive at 100% KPI (₹)', type: 'number' }, { key: 'incentive_total', label: 'Total monthly incentive (₹)', type: 'number' },
    { key: 'kpi_leads', label: 'KPI: qualified leads / month', type: 'number' }, { key: 'w_leads', label: 'Weight: leads (%)', type: 'number', default: '30' },
    { key: 'kpi_reach', label: 'KPI: reach & impressions', type: 'number' }, { key: 'w_reach', label: 'Weight: reach (%)', type: 'number', default: '15' },
    { key: 'kpi_engagement', label: 'KPI: engagement rate (%)', type: 'number' }, { key: 'w_engagement', label: 'Weight: engagement (%)', type: 'number', default: '15' },
    { key: 'kpi_followers', label: 'KPI: follower growth (%)', type: 'number' }, { key: 'w_followers', label: 'Weight: followers (%)', type: 'number', default: '10' },
    { key: 'kpi_cpl', label: 'KPI: max cost per lead (₹)', type: 'number' }, { key: 'w_cpl', label: 'Weight: cost per lead (%)', type: 'number', default: '10' },
    { key: 'w_calendar', label: 'Weight: content calendar (%)', type: 'number', default: '10' }, { key: 'w_reporting', label: 'Weight: reporting (%)', type: 'number', default: '10' }] },
];

const fmtDate = (v: string) => { const d = new Date(`${v}T00:00:00`); return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }); };
/** Form values + monthly gross → every value the letter needs (dates formatted, money in Indian style, CTC in words). */
export function offerValues(t: OfferTemplate, form: Record<string, string>, gross: number) {
  const v: Record<string, string> = {};
  for (const f of t.fields) { const x = form[f.key] ?? f.default ?? ''; v[f.key] = f.type === 'date' && x ? fmtDate(x) : f.type === 'number' && x && !f.key.startsWith('w_') && !f.key.startsWith('kpi_') ? inr(Number(x)) : x; }
  const annual = gross * 12;
  return { ...v, gross: inr(gross), ctc_annual: inr(annual), ctc_words: rupeesInWords(annual), ctc_lpa: (annual / 1e5).toFixed(2).replace(/\.00$/, '') };
}
