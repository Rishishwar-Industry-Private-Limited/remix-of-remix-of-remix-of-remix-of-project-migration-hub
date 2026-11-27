// Referral links for every website form: ?ref=CODE fills the employee / coordinator code. Browser-safe and tested.
import { z } from "zod";

export const REFERRAL_PARAM = "ref";
export const REFERRAL_STORAGE_KEY = "riloyd-referral-code";

/** Optional employee / coordinator code: letters, numbers and dashes, saved in capitals. */
export const referralCodeSchema = z.string().trim().max(40).regex(/^[A-Za-z0-9-]*$/, "Referral code can contain only letters, numbers and dashes.")
  .transform(s => s.toUpperCase()).optional().default("");

/** A code from a link or storage, or "" when it is missing or not a valid code. */
export function cleanReferralCode(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const code = raw.trim();
  return /^[A-Za-z0-9-]{2,40}$/.test(code) ? code.toUpperCase() : "";
}

export const referralForms = [
  { key: "education", label: "Student Scholarship & Sponsorship", path: "/education-support" },
  { key: "startup", label: "Startup registration", path: "/register/startup" },
  { key: "investor", label: "Investor registration", path: "/register/investor" },
  { key: "mentor", label: "Mentor registration", path: "/register/mentor" },
  { key: "business", label: "Business registration", path: "/register/business" },
  { key: "young-innovators", label: "Young Innovators 2026", path: "/young-innovators-2026" },
  { key: "funding-programme", label: "Funding Programme", path: "/funding-programme" },
  { key: "prototype-funding", label: "Prototype Funding", path: "/prototype-funding" },
  { key: "foundation", label: "RILOYD Foundation forms", path: "/foundation" },
] as const;

export function referralLink(origin: string, path: string, code: string): string {
  const clean = path.split(/[?#]/)[0] === '/contact' ? '' : cleanReferralCode(code);
  return `${origin.replace(/\/$/, "")}${path}${clean ? `?${REFERRAL_PARAM}=${encodeURIComponent(clean)}` : ""}`;
}

/** CRM lead source → the public form a customer opens to fill (or finish) it; null when the form has no public page. */
export function formKeyForLead(source: string, category = ""): (typeof referralForms)[number]["key"] | null {
  if (source === "education") return "education";
  if (source === "young_innovators") return "young-innovators";
  if (source === "foundation") return "foundation";
  if (source === "registration" || source === "programme") {
    if (category === "funding") return "funding-programme";
    if (category === "prototype") return "prototype-funding";
    if (["startup", "investor", "mentor", "business"].includes(category)) return category as "startup";
  }
  return null;
}
