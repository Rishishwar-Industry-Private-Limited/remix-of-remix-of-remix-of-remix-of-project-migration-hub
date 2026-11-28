import QRCode from "qrcode";
import { escapeLetter } from "./document";

const DEFAULT_ORIGIN = "https://riloyd.com";

export function verificationOrigin(origin?: string) {
  if (origin) return origin.replace(/\/+$/, "");
  if (typeof window !== "undefined" && window.location?.origin) return window.location.origin;
  return DEFAULT_ORIGIN;
}

export function letterVerifyUrl(
  input: { letter_number: string; reference_number: string; issue_date: string },
  origin?: string,
) {
  const params = new URLSearchParams({
    kind: "letter",
    letter: input.letter_number,
    reference: input.reference_number,
    date: input.issue_date,
  });
  return `${verificationOrigin(origin)}/verify?${params.toString()}`;
}

export function slipVerifyUrl(token: string, origin?: string) {
  const params = new URLSearchParams({ token });
  return `${verificationOrigin(origin)}/delivery-slip?${params.toString()}`;
}

export async function qrDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, { width: 528, margin: 4, errorCorrectionLevel: "M" });
}

export async function qrVerificationHtml(url: string, heading: string, code: string) {
  try {
    const src = await qrDataUrl(url);
    return `<div class="qr-verify"><img src="${src}" alt="Scan to verify" width="84" height="84"><div><b>${escapeLetter(heading)}</b><br>Scan QR code to verify authenticity<br><span>${escapeLetter(code)}</span></div></div>`;
  } catch {
    return "";
  }
}