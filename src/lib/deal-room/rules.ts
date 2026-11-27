/** Investor deal room rules: one private link per investor, NDA first, files only after the NDA is signed. */
export const NDA_VERSION = "2026-11-v1";
export const DEAL_ROOM_DAYS = 30;

export type DealRoomAccess = { revoked_at: string | null; expires_at: string; nda_signed_at: string | null };
export type DealRoomState = "revoked" | "expired" | "nda_required" | "open";

/** Where an investor stands when they open their link. */
export function dealRoomState(a: DealRoomAccess, now: Date = new Date()): DealRoomState {
  if (a.revoked_at) return "revoked";
  if (new Date(a.expires_at).getTime() <= now.getTime()) return "expired";
  return a.nda_signed_at ? "open" : "nda_required";
}

/** The typed signature must be a real name (letters, at least 3 characters). */
export function isValidSignature(name: string): boolean {
  const n = name.trim();
  return n.length >= 3 && n.length <= 120 && /\p{L}/u.test(n);
}

/** Clauses shown before the deck opens; the version is saved with the signature. */
export function ndaClauses(startup: string, investor: string): string[] {
  const s = startup.trim() || "the startup";
  return [
    `${investor.trim() || "The investor"} ("Recipient") will receive confidential information about ${s} ("Company") through RILOYD, including the pitch deck, financial figures, business plans and the pitch video.`,
    "The Recipient will use this information only to evaluate a possible investment and will not copy, share, publish or forward it to anyone outside their own investment team.",
    "The Recipient will not contact the Company's customers, employees or partners using this information without the Company's written consent.",
    "Information that is already public, or that the Recipient already had lawfully, is not confidential under this agreement.",
    "These obligations last for two (2) years from the date of signing. On request, the Recipient will delete any copies.",
    "Every opening of the deck and video is logged with date, time and IP address, and shared with the Company and RILOYD.",
  ];
}
