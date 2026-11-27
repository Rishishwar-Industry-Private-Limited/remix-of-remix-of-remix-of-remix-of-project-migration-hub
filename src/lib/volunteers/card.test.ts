import { describe, expect, it } from "vitest";
import { canDownloadLetter, letterReference, letterValidTill, verifyVerdict, volunteerVerifyUrl } from "./card";

describe("volunteer authorisation letter", () => {
  it("is valid for 12 months from download", () => expect(letterValidTill(new Date("2026-11-18T10:00:00Z"))).toBe("2027-11-18"));
  it("only active volunteers can download it", () => { expect(canDownloadLetter({ status: "active" })).toBe(true); expect(canDownloadLetter({ status: "inactive" })).toBe(false); });
  it("QR opens the public verify page for the token", () => expect(volunteerVerifyUrl("https://riloyd.com/", "abc123")).toBe("https://riloyd.com/verify?kind=volunteer&token=abc123"));
  it("reference carries the volunteer code and date", () => expect(letterReference("VOL-00012", new Date("2026-11-18T10:00:00Z"))).toBe("RIL/VOL/AUTH/VOL-00012/20261118"));
  it("scan shows not active once the volunteer is deactivated", () => { expect(verifyVerdict("active")).toBe("valid"); expect(verifyVerdict("inactive")).toBe("not_active"); });
});
