/** Payment drop-off follow-up: someone got a reference number but has not paid. */
export type NurtureStep = "reminder_1h" | "morning" | "call";
export const nurtureSteps: { key: NurtureStep; label: string; when: string }[] = [
  { key: "reminder_1h", label: "1-hour WhatsApp reminder", when: "1 hour after registering" },
  { key: "morning", label: "Next-morning WhatsApp", when: "the next morning" },
  { key: "call", label: "Call task for the BDE", when: "on day 3" },
];

/** WhatsApp number in international digits: 10-digit Indian mobiles get 91 in front. Empty when unusable. */
export function waNumber(phone: string | null | undefined): string {
  let d = String(phone ?? "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  if (d.length === 10) return `91${d}`;
  return d.length >= 11 && d.length <= 15 ? d : "";
}

export function nurtureMessage(step: Exclude<NurtureStep, "call">, p: { name: string; programme: string; ref: string; link: string }): string {
  const hi = p.name.trim() ? `Hi ${p.name.trim().split(/\s+/)[0]},` : "Hi,";
  return step === "reminder_1h"
    ? `${hi} your ${p.programme} registration (ref ${p.ref}) is pending — only the payment is left. Complete it here: ${p.link}`
    : `${hi} last 48 hours for early evaluation of your ${p.programme} application (ref ${p.ref}). Complete your payment here: ${p.link}`;
}

export function waDirectUrl(phone: string, text: string): string {
  const n = waNumber(phone);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : "";
}
