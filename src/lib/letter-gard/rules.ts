export const letterStates = ["draft", "pending", "approved", "rejected", "revoked"] as const;
export type LetterState = (typeof letterStates)[number];
export function canIssueNumber(state: LetterState, admin: boolean) {
  return state === "pending" && admin;
}
export function canEditLetter(state: LetterState) {
  return state === "draft" || state === "rejected";
}
export function letterCodeSlug(label: string, fallback = "GEN"): string {
  const v = label.trim().toLowerCase();
  if (!v) return fallback;
  if (v.includes("human resource") || v.includes("hr & employee") || v === "hr" || v === "employment") return "HR";
  if (v.includes("administration") || v.includes("office management") || v === "admin") return "ADMIN";
  if (v.includes("finance") || v.includes("accounts") || v.includes("payment")) return "FIN";
  if (v.includes("legal") || v.includes("compliance") || v.includes("mou") || v.includes("agreement")) return "LEGAL";
  if (v.includes("business correspondence") || v.includes("business proposal") || v.includes("partnership")) return "BIZ";
  if (v.includes("official communication") || v.includes("government")) return "OFF";
  if (v.includes("client")) return "CLIENT";
  if (v.includes("vendor")) return "VENDOR";
  if (v.includes("marketing")) return "MKT";
  if (v.includes("sales")) return "SALES";
  if (v.includes("support")) return "SUP";
  if (v.includes("venture") || v.includes("startup") || v.includes("funding")) return "VEN";
  if (v.includes("job offer") || v === "offer letter" || v === "offer") return "OFFER";
  if (v.includes("appointment")) return "APPT";
  if (v.includes("confirmation")) return "CONF";
  if (v.includes("probation")) return "PROB";
  if (v.includes("promotion")) return "PROMO";
  if (v.includes("salary revision")) return "SALREV";
  if (v.includes("salary increment")) return "INCR";
  if (v.includes("salary certificate")) return "SALCRT";
  if (v.includes("transfer")) return "TRNS";
  if (v.includes("warning")) return "WARN";
  if (v.includes("show cause")) return "SCN";
  if (v.includes("performance improvement") || v.includes("pip")) return "PIP";
  if (v.includes("suspension")) return "SUSP";
  if (v.includes("resignation")) return "RESIGN";
  if (v.includes("relieving")) return "RELV";
  if (v.includes("experience")) return "EXP";
  if (v.includes("termination")) return "TERM";
  if (v.includes("appreciation")) return "APPR";
  if (v.includes("no objection") || v.includes("noc")) return "NOC";
  if (v.includes("verification")) return "VERIF";
  if (v.includes("circular")) return "CIRC";
  if (v.includes("office order")) return "ORDER";
  if (v.includes("memo")) return "MEMO";
  if (v.includes("meeting invitation")) return "MTGINV";
  if (v.includes("meeting confirmation")) return "MTGCNF";
  if (v.includes("meeting minutes") || v.includes("mom")) return "MOM";
  if (v.includes("policy")) return "POL";
  if (v.includes("notice")) return "NOTICE";
  if (v.includes("authorization") || v.includes("authorisation")) return "AUTH";
  if (v.includes("invitation")) return "INV";
  if (v.includes("complaint")) return "CMPL";
  if (v.includes("collaboration")) return "COLLAB";
  if (v.includes("resolution")) return "RES";
  const cleaned = label.trim().replace(/[^A-Za-z0-9]+/g, "").toUpperCase();
  return cleaned ? cleaned.slice(0, 8) : fallback;
}
export function letterReferenceScope(category: string, letterType = "", categoryCode?: string, subcategoryCode?: string): string {
  const [parentRaw = "", childRaw = ""] = category.split(" / ");
  const catCode = (categoryCode?.trim().toUpperCase() || letterCodeSlug(parentRaw, "GEN"));
  const childName = childRaw.trim();
  const ltype = letterType.trim();
  let subCode = subcategoryCode?.trim().toUpperCase() || "";
  if (!subCode) {
    if (childName) subCode = letterCodeSlug(childName, "");
    else if (ltype && !["letter", "official letter", "custom letter", "general"].includes(ltype.toLowerCase())) {
      subCode = letterCodeSlug(ltype, "");
    }
  }
  return subCode && subCode !== catCode ? `${catCode}/${subCode}` : catCode;
}
export function letterNumbers(
  year: number,
  centralSerial: number,
  direction: "outgoing" | "incoming",
  refOpts?: { category?: string; letterType?: string; categoryCode?: string; subcategoryCode?: string; refSerial?: number; orgPrefix?: string; outgoingCode?: string; incomingCode?: string; referenceCode?: string },
) {
  const org = refOpts?.orgPrefix || "RILOYD";
  const dirCode = direction === "incoming" ? (refOpts?.incomingCode || "IN") : (refOpts?.outgoingCode || "OUT");
  const refCode = refOpts?.referenceCode || "REF";
  const centralSuffix = `${year}/${String(centralSerial).padStart(6, "0")}`;
  const scope = refOpts?.category || refOpts?.categoryCode
    ? letterReferenceScope(refOpts.category ?? "", refOpts.letterType ?? "", refOpts.categoryCode, refOpts.subcategoryCode)
    : "";
  const refSerial = refOpts?.refSerial ?? centralSerial;
  const refSuffix = `${scope ? `${scope}/` : ""}${year}/${String(refSerial).padStart(6, "0")}`;
  return {
    letterNumber: `${org}/${dirCode}/${centralSuffix}`,
    referenceNumber: `${org}/${refCode}/${refSuffix}`,
  };
}
export type LetterRecord = {
  offer_snapshot?: import("./offers").OfferSnapshot | null;
  id: string;
  direction: "incoming" | "outgoing";
  title: string;
  category: string;
  letter_type: string;
  party: string;
  department: string;
  issue_date: string;
  received_date: string | null;
  external_reference: string;
  content: string;
  status: LetterState;
  letter_number: string | null;
  reference_number: string | null;
  created_by: string;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  note: string;
  dispatch_mode: string;
  dispatched_at: string | null;
  valid_until: string | null;
  signatory_id?: string | null;
  recipient_address?: string;
  salutation?: string;
  closing_text?: string;
  cc?: string;
  enclosures?: string;
  creator_name?: string;
  creator_designation?: string;
  creator_email?: string;
  creator_phone?: string;
  verifier_name?: string;
  verifier_designation?: string;
  verifier_email?: string;
  verifier_phone?: string;
  verifier_signature_text?: string;
  verifier_signature_image?: string;
  verifier_stamp_image?: string;
  verification_hash?: string;
  letter_details?: Record<string, unknown>;
  updated_at?: string;
  release_date?: string | null;
  deleted_at?: string | null;
  revision?: number;
};

export type LetterCompleteness = Pick<LetterRecord, "title" | "party" | "content"> & Partial<Pick<LetterRecord, "salutation" | "closing_text">>;
export function isLetterComplete(letter: LetterCompleteness) {
  return [letter.title, letter.party, letter.content, letter.salutation ?? "Dear Sir/Madam,", letter.closing_text ?? "Thanking you,"].every((value) => value.trim().length > 0);
}
export function canChooseLetterhead(admin: boolean, selectedStaffAccess: boolean) {
  return admin || selectedStaffAccess;
}
export function documentWatermark(status: string) {
  return status === "approved" || status === "verified" ? null : status === "revoked" ? "REVOKED" : "UNVERIFIED";
}
export function financialYear(date: string): string {
  const [y = 0, m = 1] = date.split("-").map(Number);
  const start = m < 4 ? y - 1 : y;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}
const fixed = (v: string, len: number) => v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, len).padEnd(len, "X");
/** Mirrors SQL letter_gard_act: SERIES/FY/NNNNNN and DEP/FY/CATG/S/NNNNNN. */
export function seriesLetterNumbers(o: { issueDate: string; series: "RIPL" | "RBRD"; serial: number; refSerial: number; department?: string; category: string; letterType?: string; documentType?: string; incoming?: boolean }) {
  const pfx = o.incoming ? "RCV/" : "";
  const fy = financialYear(o.issueDate);
  const [parent = "", child = ""] = o.category.split(" / ");
  const deptSlug = letterCodeSlug(o.department?.trim() || parent, "GEN");
  const dep = ({ HR: "HRD", ADMIN: "ADM", LEGAL: "LEG", GEN: "GEN" } as Record<string, string>)[deptSlug] ?? fixed(deptSlug, 3);
  const lt = (o.letterType ?? "").trim();
  const catSrc = child.trim() || (lt && !["letter", "official letter", "custom letter", "general"].includes(lt.toLowerCase()) ? lt : parent);
  const cat = fixed(letterCodeSlug(catSrc, "GENL"), 4);
  const sub = fixed(o.documentType?.trim() || "Letter", 1);
  const pad = (n: number) => String(n).padStart(6, "0");
  return { letterNumber: `${pfx}${o.series}/${fy}/${pad(o.serial)}`, referenceNumber: `${pfx}${dep}/${fy}/${cat}/${sub}/${pad(o.refSerial)}` };
}
