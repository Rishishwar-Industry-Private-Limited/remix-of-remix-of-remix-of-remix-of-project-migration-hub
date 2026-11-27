import { describe, expect, it } from "vitest";
import { normalizeWhatsAppNumber, whatsappChatUrl, waTemplateText } from "./whatsapp-chat";

describe("whatsapp chat", () => {
  it("adds 91 to a 10-digit Indian mobile", () => expect(normalizeWhatsAppNumber("98765 43210")).toBe("919876543210"));
  it("drops leading 0 and +", () => { expect(normalizeWhatsAppNumber("09876543210")).toBe("919876543210"); expect(normalizeWhatsAppNumber("+91 98765-43210")).toBe("919876543210"); });
  it("rejects short or landline-looking numbers", () => { expect(normalizeWhatsAppNumber("12345")).toBeNull(); expect(normalizeWhatsAppNumber("2212345678")).toBeNull(); });
  it("builds a chat link with encoded text", () => expect(whatsappChatUrl("9876543210", "Hi & bye")).toBe("https://wa.me/919876543210?text=Hi%20%26%20bye"));
  it("no link for a bad number", () => expect(whatsappChatUrl("abc")).toBeNull());
  it("payment reminder carries the reference", () => expect(waTemplateText("payment_reminder", { name: "Asha", reference: "R123" })).toContain("(Ref: R123)"));
});
