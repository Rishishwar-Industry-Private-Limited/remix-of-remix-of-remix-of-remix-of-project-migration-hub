import { describe, expect, it } from "vitest";
import { letterVerifyUrl, slipVerifyUrl } from "./qr";
import { slipDocument } from "./slip";

describe("Letter Gard QR verification", () => {
  it("builds a /verify QR URL with letter, reference, and issue date", () => {
    const url = letterVerifyUrl(
      { letter_number: "RIPL/26-27/000001", reference_number: "HR/26-27/GEN/S/000001", issue_date: "2026-11-27" },
      "https://riloyd.com",
    );
    expect(url).toBe(
      "https://riloyd.com/verify?kind=letter&letter=RIPL%2F26-27%2F000001&reference=HR%2F26-27%2FGEN%2FS%2F000001&date=2026-11-27",
    );
  });

  it("builds a /delivery-slip QR URL with receipt token", () => {
    const token = "a".repeat(64);
    expect(slipVerifyUrl(token, "https://riloyd.com")).toBe(`https://riloyd.com/delivery-slip?token=${token}`);
  });

  it("embeds a data:image/png QR code inside generated receiving/dispatch slips", async () => {
    const html = await slipDocument(
      {
        receipt_number: "RCV/26-27/000001",
        receipt_token: "b".repeat(64),
        direction: "incoming",
        title: "Notice from Bank",
        party: "State Bank",
        external_reference: "EXT-1",
        letter_number: "RIPL/26-27/000002",
        reference_number: "ADM/26-27/GEN/S/000002",
        data: {
          mode: "hand",
          occurred_at: "2026-11-27T10:00:00.000Z",
          person: "Ravi Kumar",
          organisation: "State Bank",
          address: "",
          email: "",
          phone: "",
          handler: "Front Desk",
          location: "Gwalior Office",
          carrier: "",
          tracking: "",
          message_id: "",
          sender_email: "",
          documents: "Original signed letter",
          condition: "Good",
          proof: "",
          notes: "",
          status: "received",
        },
        actor_name: "Front Desk",
        created_at: "2026-11-27T10:00:00.000Z",
      },
      "https://riloyd.com",
    );
    expect(html).toContain('class="qr-verify"');
    expect(html).toContain("data:image/png;base64,");
    expect(html).toContain("RCV/26-27/000001");
  });
});