/** Volunteer authorisation letter & QR verification rules (browser-safe). */
export const LETTER_VALID_MONTHS = 12;

/** Public page opened by the QR code on the letter. */
export const volunteerVerifyUrl = (origin: string, token: string) => `${origin.replace(/\/$/, "")}/verify?kind=volunteer&token=${encodeURIComponent(token)}`;

/** A letter is valid for 12 months from the day it is downloaded (and only while the volunteer stays active). */
export function letterValidTill(issued: Date): string {
  const d = new Date(Date.UTC(issued.getUTCFullYear(), issued.getUTCMonth() + LETTER_VALID_MONTHS, issued.getUTCDate()));
  return d.toISOString().slice(0, 10);
}

/** Letter reference number printed at the top: RIL/VOL/AUTH/<volunteer code>/<yyyymmdd>. */
export const letterReference = (volunteerCode: string, issued: Date) => `RIL/VOL/AUTH/${volunteerCode}/${issued.toISOString().slice(0, 10).replace(/-/g, "")}`;

/** Only active volunteers can download an authorisation letter. */
export const canDownloadLetter = (v: { status: string }) => v.status === "active";

/** What the verify page shows after scanning: valid only while the volunteer is active. */
export const verifyVerdict = (status: string) => status === "active" ? "valid" as const : "not_active" as const;
