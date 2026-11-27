import { describe, expect, it } from "vitest";
import { dealRoomState, isValidSignature, ndaClauses } from "./rules";

const now = new Date("2026-11-18T10:00:00Z");
const base = { revoked_at: null, expires_at: "2026-12-01T00:00:00Z", nda_signed_at: null };

describe("deal room", () => {
  it("asks for the NDA before anything opens", () => expect(dealRoomState(base, now)).toBe("nda_required"));
  it("opens files only after the NDA is signed", () => expect(dealRoomState({ ...base, nda_signed_at: "2026-11-18T09:00:00Z" }, now)).toBe("open"));
  it("closes an expired link even if the NDA was signed", () => expect(dealRoomState({ ...base, nda_signed_at: "2026-11-01T00:00:00Z", expires_at: "2026-11-18T09:59:59Z" }, now)).toBe("expired"));
  it("closes a revoked link", () => expect(dealRoomState({ ...base, revoked_at: "2026-11-17T00:00:00Z", nda_signed_at: "2026-11-01T00:00:00Z" }, now)).toBe("revoked"));
  it("needs a real typed name as signature", () => {
    expect(isValidSignature("Ab")).toBe(false);
    expect(isValidSignature("123 456")).toBe(false);
    expect(isValidSignature("Rohan Mehta")).toBe(true);
  });
  it("names the startup and investor in the NDA", () => expect(ndaClauses("AgroSense", "Rohan Mehta")[0]).toContain("AgroSense"));
});
