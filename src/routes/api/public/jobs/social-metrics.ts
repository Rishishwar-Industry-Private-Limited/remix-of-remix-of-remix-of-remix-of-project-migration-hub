import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { fillServerEnvAliases } from "@/lib/server-env";

/** Scheduled every 30 minutes: likes, reach, impressions and followers from the platforms, plus new LinkedIn comments. GET = Vercel Cron, POST = Lovable scheduler; both need the secret. */
async function run({ request }: { request: Request }) {
  fillServerEnvAliases(process.env as Record<string, string | undefined>);
  const authFailure = await authenticateCronRequest(request);
  if (authFailure) return authFailure;
  try {
    const { runSocialMetrics } = await import("@/lib/social/metrics.server");
    const result = await runSocialMetrics();
    return Response.json({ ok: true, ...result });
  } catch (e) {
    console.error("Social numbers run failed; will retry next run", e);
    return Response.json({ ok: false, error: e instanceof Error ? e.message : "failed" }, { status: 503 });
  }
}

export const Route = createFileRoute("/api/public/jobs/social-metrics")({
  staticData: { sitemap: false },
  server: { handlers: { GET: run, POST: run } },
});
