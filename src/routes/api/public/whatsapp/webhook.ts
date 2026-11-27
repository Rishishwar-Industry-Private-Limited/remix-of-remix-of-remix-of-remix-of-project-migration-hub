import { createFileRoute } from "@tanstack/react-router";
import { fillServerEnvAliases } from "@/lib/server-env";
import { verifyMetaSignature } from "@/lib/meta-leads";

/**
 * Meta WhatsApp Cloud API webhook (delivery ticks).
 * GET: Meta's subscription check with the verify token saved in Admin → Integrations.
 * POST: must carry a valid X-Hub-Signature-256 (App secret); stored in the inbox first, then applied. Unfinished rows are retried by the scheduled job.
 */
async function verify({ request }: { request: Request }) {
  fillServerEnvAliases(process.env as Record<string, string | undefined>);
  const url = new URL(request.url);
  const { integrationCredentials } = await import("@/lib/integrations/store.server");
  const expected = (await integrationCredentials("whatsapp_cloud"))?.["verify_token"];
  if (url.searchParams.get("hub.mode") === "subscribe" && expected && url.searchParams.get("hub.verify_token") === expected) {
    const challenge = url.searchParams.get("hub.challenge") ?? "";
    if (/^[A-Za-z0-9_-]{1,200}$/.test(challenge)) return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new Response("Forbidden", { status: 403 });
}

async function receive({ request }: { request: Request }) {
  fillServerEnvAliases(process.env as Record<string, string | undefined>);
  const { integrationCredentials } = await import("@/lib/integrations/store.server");
  const secret = (await integrationCredentials("whatsapp_cloud"))?.["app_secret"];
  if (!secret) return new Response("Not configured", { status: 503 });
  const raw = await request.text();
  if (raw.length > 4 * 1024 * 1024 || !(await verifyMetaSignature(raw, request.headers.get("x-hub-signature-256"), secret))) return new Response("Unauthorized", { status: 401 });
  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { return new Response("Bad request", { status: 400 }); }
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw)))).map(b => b.toString(16).padStart(2, "0")).join("");
  const field = (payload as { entry?: { changes?: { field?: string; value?: { statuses?: unknown[] } }[] }[] })?.entry?.[0]?.changes?.[0];
  const event = field?.value?.statuses ? "whatsapp.status" : `whatsapp.${field?.field ?? "unknown"}`;
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: existing } = await db.from("whatsapp_webhook_events").select("id, processed_at").eq("delivery_id", digest).maybeSingle();
  let id = existing?.id as string | undefined;
  if (existing?.processed_at) return new Response("OK");
  if (!id) {
    const { data, error } = await db.from("whatsapp_webhook_events").insert({ delivery_id: digest, event, payload: payload as never }).select("id").single();
    if (error) { console.error("WhatsApp webhook: store failed", error.message); return new Response("Retry", { status: 500 }); }
    id = data.id;
  }
  if (event !== "whatsapp.status") { await db.from("whatsapp_webhook_events").update({ processed_at: new Date().toISOString() }).eq("id", id); return new Response("OK"); }
  const { processEventRow } = await import("@/lib/whatsapp/sender.server");
  const ok = await processEventRow(id!, payload);
  return new Response(ok ? "OK" : "Retry", { status: ok ? 200 : 500 });
}

export const Route = createFileRoute("/api/public/whatsapp/webhook")({
  staticData: { sitemap: false },
  server: { handlers: { GET: verify, POST: receive } },
});
