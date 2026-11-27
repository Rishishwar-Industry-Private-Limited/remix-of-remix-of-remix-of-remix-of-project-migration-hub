import { describe, expect, it } from "vitest";
import { nurtureMessage, waDirectUrl, waNumber } from "./nurture";

describe("payment drop-off nurture", () => {
  it("adds 91 to a 10-digit Indian mobile", () => { expect(waNumber("98765 43210")).toBe("919876543210"); expect(waNumber("09876543210")).toBe("919876543210"); });
  it("refuses numbers that are too short", () => { expect(waNumber("12345")).toBe(""); expect(waDirectUrl("12345", "x")).toBe(""); });
  it("1-hour message says registration is pending with the link", () => {
    const m = nurtureMessage("reminder_1h", { name: "Asha Rao", programme: "Funding Programme", ref: "RIL-1", link: "https://riloyd.in/funding-programme#register" });
    expect(m).toContain("Hi Asha,"); expect(m).toContain("registration (ref RIL-1) is pending"); expect(m).toContain("https://riloyd.in/funding-programme#register");
  });
  it("next-morning message mentions the last 48 hours", () => {
    expect(nurtureMessage("morning", { name: "", programme: "Prototype Funding", ref: "RIL-2", link: "L" })).toContain("last 48 hours for early evaluation");
  });
});
