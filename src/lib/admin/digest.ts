export type DigestPerson = { name: string; role: string; amount?: number; target?: number };
export type Digest = {
  day: string;
  forms: Record<string, number>;
  money: { sales_recorded: number; sales_verified: number; programme_received: number; programme_verified: number; education_received: number; education_verified: number; waiting_check: number };
  sales: { achieved: DigestPerson[]; zero_broken: DigestPerson[]; still_zero: DigestPerson[]; team_size: number };
  hr: { absent: number; on_leave: number; present: number; not_marked: number };
  finance: { volunteer_payouts: number; volunteer_payouts_amount: number; referral_payouts: number; referral_payouts_amount: number };
};

const inr = (n: number) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;
export const totalForms = (d: Digest) => Object.values(d.forms).reduce((a, n) => a + (Number(n) || 0), 0);
export const totalReceived = (d: Digest) => Number(d.money.sales_recorded) + Number(d.money.programme_received) + Number(d.money.education_received);
export const totalVerified = (d: Digest) => Number(d.money.sales_verified) + Number(d.money.programme_verified) + Number(d.money.education_verified);

/** Short evening summary for WhatsApp / email. */
export function digestText(d: Digest): string {
  const forms = Object.entries(d.forms).filter(([, n]) => Number(n) > 0).map(([k, n]) => `• ${k}: ${n}`);
  const names = (l: DigestPerson[], max = 8) => l.length ? l.slice(0, max).map(p => p.name).join(", ") + (l.length > max ? ` +${l.length - max} more` : "") : "None";
  return [
    `RILOYD daily summary — ${new Date(`${d.day}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`,
    "",
    `New forms today: ${totalForms(d)}`, ...forms,
    "",
    `Money received today: ${inr(totalReceived(d))} (verified ${inr(totalVerified(d))})`,
    `Payments waiting for check: ${d.money.waiting_check}`,
    "",
    `Target achieved (month): ${names(d.sales.achieved)}`,
    `Zero broken today: ${names(d.sales.zero_broken)}`,
    `Still at zero this month: ${d.sales.still_zero.length} of ${d.sales.team_size}`,
    "",
    `HR: ${d.hr.absent} absent, ${d.hr.on_leave} on leave, ${d.hr.not_marked} not marked`,
    `Finance: ${d.finance.volunteer_payouts} volunteer payouts pending (${inr(d.finance.volunteer_payouts_amount)}), ${d.finance.referral_payouts} referral payouts pending (${inr(d.finance.referral_payouts_amount)})`,
  ].join("\n");
}
