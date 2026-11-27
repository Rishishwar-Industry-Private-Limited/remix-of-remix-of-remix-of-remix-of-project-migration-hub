import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { fillServerEnvAliases } from "@/lib/server-env";

/** Scheduled every 2 minutes: AI summary + priority for new CRM leads. GET = Vercel Cron, POST = Lovable scheduler; both need the secret. */
async function run({ request }: { request: Request }) {
  fillServerEnvAliases(process.env as Record<string, string | undefined>);
  const authFailure = await authenticateCronRequest(request);
  if (authFailure) return authFailure;
  try {
    const { runLeadSummaries } = await import("@/lib/crm/lead-summary.server");
    const result = await runLeadSummaries();
    if (result.done || result.failed) console.log("Lead summaries", JSON.stringify(result));
    return Response.json({ ok: true, ...result });
  } catch (e) {
    console.error("Lead summary run failed; will retry next run", e);
    return Response.json({ ok: false, error: e instanceof Error ? e.message : "failed" }, { status: 503 });
  }
}

export const Route = createFileRoute("/api/public/jobs/lead-summary")({
  staticData: { sitemap: false },
  server: { handlers: { GET: run, POST: run } },
});
