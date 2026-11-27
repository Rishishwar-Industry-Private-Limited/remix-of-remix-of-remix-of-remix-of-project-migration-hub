import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { dealRoomState, isValidSignature, ndaClauses, NDA_VERSION, type DealRoomState } from "./rules";

const tokenSchema = z.string().regex(/^[a-f0-9]{48,80}$/i);
type Db = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

export type DealRoomView = {
  state: DealRoomState; investorName: string; investorFirm: string; expiresAt: string;
  startup: { name: string; founder: string; programme: string; stage: string; sector: string; location: string };
  nda: { version: string; clauses: string[]; signedAt: string | null; signedName: string };
  /** Only after the NDA is signed. */
  details: null | { fundingRequired: string; pitchSummary: string; product: string; problem: string; targetMarket: string; traction: string; hasDeck: boolean; hasVideo: boolean };
};

const str = (d: Record<string, unknown>, k: string) => (typeof d[k] === "string" ? String(d[k]) : "");

async function load(db: Db, token: string) {
  const { data: access } = await db.from("deal_room_access").select("*").eq("token", token.toLowerCase()).maybeSingle();
  if (!access) return null;
  const { data: app } = await db.from("registration_applications").select("id, application_code, category, full_name, details, document_path").eq("id", access.application_id).maybeSingle();
  if (!app) return null;
  return { access, app, details: (app.details ?? {}) as Record<string, unknown> };
}

/** Alerts Admins and the desk member who created the link (shown in their notification bell). */
async function notify(db: Db, createdBy: string | null, title: string, body: string) {
  const { data: admins } = await db.from("user_roles").select("user_id").eq("role", "admin");
  const ids = [...new Set([...(admins ?? []).map(a => a.user_id), ...(createdBy ? [createdBy] : [])])];
  if (ids.length) await db.from("notifications").insert(ids.map(user_id => ({ user_id, kind: "alert", title, body, link: "/ventures" })));
}

async function clientIp() {
  const { getRequestHeader } = await import("@tanstack/react-start/server");
  return getRequestHeader("cf-connecting-ip") ?? null;
}

/** Public: an investor opens their private link. Business details appear only after the NDA is signed. */
export const openDealRoom = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => z.object({ token: tokenSchema }).parse(v))
  .handler(async ({ data }): Promise<DealRoomView | null> => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const row = await load(db, data.token); if (!row) return null;
    const { access, app, details } = row;
    const state = dealRoomState(access);
    if (state === "open" || state === "nda_required") {
      await db.from("deal_room_access").update({ view_count: access.view_count + 1, last_viewed_at: new Date().toISOString() }).eq("id", access.id);
      await db.from("deal_room_events").insert({ access_id: access.id, action: "opened" });
    }
    const startupName = str(details, "startupName") || app.full_name;
    return {
      state, investorName: access.investor_name, investorFirm: access.investor_firm, expiresAt: access.expires_at,
      startup: { name: startupName, founder: app.full_name, programme: app.category === "prototype" ? "Prototype Funding" : "Funding Programme", stage: str(details, "startupStage"), sector: str(details, "industry"), location: str(details, "location") || str(details, "headquarter") },
      nda: { version: NDA_VERSION, clauses: ndaClauses(startupName, access.investor_name), signedAt: access.nda_signed_at, signedName: access.nda_signed_name },
      details: state === "open" ? { fundingRequired: str(details, "fundingRequired"), pitchSummary: str(details, "pitchSummary"), product: str(details, "product"), problem: str(details, "problem"),
        targetMarket: str(details, "targetMarket"), traction: str(details, "traction"), hasDeck: Boolean(app.document_path), hasVideo: Boolean(str(details, "videoLink")) } : null,
    };
  });

/** Public: one-click NDA. Saves typed name, time, IP address and NDA version; alerts Admin and the desk. */
export const signDealRoomNda = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => z.object({ token: tokenSchema, name: z.string().max(120), agree: z.literal(true) }).parse(v))
  .handler(async ({ data }) => {
    if (!isValidSignature(data.name)) throw new Error("Type your full name to sign.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const row = await load(db, data.token); if (!row) throw new Error("This link is not valid.");
    const state = dealRoomState(row.access);
    if (state === "revoked" || state === "expired") throw new Error("This deal room link is no longer active. Ask RILOYD for a new one.");
    if (state === "open") return { ok: true };
    const { error } = await db.from("deal_room_access").update({ nda_signed_at: new Date().toISOString(), nda_signed_name: data.name.trim(), nda_ip: await clientIp(), nda_version: NDA_VERSION }).eq("id", row.access.id).is("nda_signed_at", null);
    if (error) throw new Error("The NDA could not be saved. Please try again.");
    await db.from("deal_room_events").insert({ access_id: row.access.id, action: "nda_signed" });
    const startup = str(row.details, "startupName") || row.app.full_name;
    await notify(db, row.access.created_by, `NDA signed: ${row.access.investor_name}`, `${row.access.investor_name}${row.access.investor_firm ? ` (${row.access.investor_firm})` : ""} signed the NDA for ${startup} · ${row.app.application_code}.`);
    return { ok: true };
  });

/** Public: opens the deck (10-minute link) or the pitch video after the NDA; every opening is logged and alerted. */
export const openDealRoomFile = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => z.object({ token: tokenSchema, kind: z.enum(["deck", "video"]) }).parse(v))
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const row = await load(db, data.token); if (!row) throw new Error("This link is not valid.");
    if (dealRoomState(row.access) !== "open") throw new Error("Sign the NDA first.");
    let url = "";
    if (data.kind === "deck") {
      if (!row.app.document_path) throw new Error("No pitch deck has been uploaded yet.");
      const { data: signed } = await db.storage.from("registration-documents").createSignedUrl(row.app.document_path, 600);
      url = signed?.signedUrl ?? ""; if (!url) throw new Error("The pitch deck could not be opened. Try again.");
    } else {
      url = str(row.details, "videoLink"); if (!/^https:\/\//i.test(url)) throw new Error("No pitch video link was shared.");
    }
    const action = data.kind === "deck" ? "deck_opened" : "video_opened";
    const { count } = await db.from("deal_room_events").select("id", { count: "exact", head: true }).eq("access_id", row.access.id).eq("action", action);
    await db.from("deal_room_events").insert({ access_id: row.access.id, action });
    if (!count) {
      const startup = str(row.details, "startupName") || row.app.full_name;
      await notify(db, row.access.created_by, `Investor viewed the ${data.kind === "deck" ? "pitch deck" : "pitch video"}`, `${row.access.investor_name}${row.access.investor_firm ? ` (${row.access.investor_firm})` : ""} opened the ${data.kind === "deck" ? "pitch deck" : "pitch video"} of ${startup} · ${row.app.application_code}.`);
    }
    return { url };
  });

/** Ventures desk: create a private link for one investor on one Funding / Prototype application. */
export const createDealRoomLink = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ applicationId: z.string().uuid(), investorName: z.string().trim().min(2).max(120), investorFirm: z.string().trim().max(160), investorEmail: z.string().trim().max(200).refine(e => !e || /^\S+@\S+\.\S+$/.test(e), "Enter a valid email or leave it blank.") }).parse(v))
  .handler(async ({ context, data }) => {
    const { data: ok } = await context.supabase.rpc("pitch_can_score");
    if (ok !== true) throw new Error("Ventures desk access required.");
    const { data: row, error } = await context.supabase.from("deal_room_access").insert({ application_id: data.applicationId, investor_name: data.investorName, investor_firm: data.investorFirm, investor_email: data.investorEmail, created_by: context.userId }).select("id, token").single();
    if (error || !row) throw new Error("The link could not be created. Try again.");
    return row;
  });
