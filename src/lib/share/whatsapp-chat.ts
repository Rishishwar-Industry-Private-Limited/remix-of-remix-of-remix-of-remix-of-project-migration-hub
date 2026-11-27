import { msgTemplates, renderTemplate, type MsgFields, type MsgKey, type MsgLang } from "@/lib/messages/templates";
// Browser-safe WhatsApp chat helpers (tested): phone clean-up, chat links and ready message templates.

/** Digits-only number with country code; 10-digit Indian mobiles get 91. Returns null when not a usable mobile number. */
export function normalizeWhatsAppNumber(input: string): string | null {
  let d = (input ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  if (d.length === 10 && /^[6-9]/.test(d)) d = `91${d}`;
  if (d.length < 11 || d.length > 15) return null;
  return d;
}

/** Opens a chat with this number in the user's own WhatsApp (phone app or WhatsApp Web). */
export function whatsappChatUrl(phone: string, text = ""): string | null {
  const n = normalizeWhatsAppNumber(phone);
  if (!n) return null;
  const t = text.trim();
  return `https://wa.me/${n}${t ? `?text=${encodeURIComponent(t)}` : ""}`;
}

// Ready-made messages come from the shared English + Hindi library in lib/messages/templates.ts.
export type WaTemplateKey = MsgKey;
export type WaFields = MsgFields;
export const waTemplates = msgTemplates.map(t => ({ key: t.key, label: t.label, group: t.group, needs: t.needs }));

/** Message text for a template; blank fields are left out cleanly. */
export function waTemplateText(key: WaTemplateKey, f: WaFields, lang: MsgLang = "en"): string {
  return renderTemplate(key, f, lang).text;
}
