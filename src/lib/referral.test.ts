import { describe, expect, it } from "vitest";
import { cleanReferralCode, referralCodeSchema, referralForms, referralLink } from "./referral";

describe("referral links", () => {
  it("builds a link for every form with the code in capitals", () => {
    expect(referralLink("https://www.riloyd.in/", "/register/mentor", "bde-01")).toBe("https://www.riloyd.in/register/mentor?ref=BDE-01");
    expect(referralForms.map(f => f.path)).toContain("/education-support");
    expect(referralForms.length).toBe(9);
    expect(referralForms.map(f => f.path)).toEqual(expect.arrayContaining(['/funding-programme', '/prototype-funding', '/young-innovators-2026']));
  });
  it('contact has neither a referral option nor a referral URL', () => {
    expect(referralForms.some(f => String(f.path) === '/contact')).toBe(false);
    expect(referralLink('https://www.riloyd.in', '/contact', 'BDE-01')).toBe('https://www.riloyd.in/contact');
  });
  it("ignores codes that are not letters, numbers or dashes", () => {
    expect(cleanReferralCode("<script>")).toBe("");
    expect(cleanReferralCode("A")).toBe("");
    expect(referralLink("https://x.in", "/foundation", "bad code")).toBe("https://x.in/foundation");
  });
  it("form code field is optional and rejects symbols", () => {
    expect(referralCodeSchema.parse(undefined)).toBe("");
    expect(referralCodeSchema.parse(" emp7 ")).toBe("EMP7");
    expect(referralCodeSchema.safeParse("a b").success).toBe(false);
  });
});

import { formKeyForLead } from "./referral";
describe("fill-form link for a lead", () => {
  it("opens the same public form the lead came from", () => {
    expect(formKeyForLead("education")).toBe("education");
    expect(formKeyForLead("young_innovators")).toBe("young-innovators");
    expect(formKeyForLead("registration", "funding")).toBe("funding-programme");
    expect(formKeyForLead("programme", "prototype")).toBe("prototype-funding");
    expect(formKeyForLead("enquiry")).toBeNull();
  });
});
