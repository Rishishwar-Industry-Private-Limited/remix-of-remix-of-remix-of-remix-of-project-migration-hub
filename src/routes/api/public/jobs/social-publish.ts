import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { fillServerEnvAliases } from "@/lib/server-env";

/** Scheduled every 5 minutes: approved posts whose go-live time has come go out to Facebook, Instagram and LinkedIn. GET = Vercel Cron, POST = Lovable scheduler; both need the secret. */
async function run({ request }: { request: Request }) {
  fillServerEnvAliases(process.env as Record<string, string | undefined>);
  const authFailure = await authenticateCronRequest(request);
  if (authFailure) return authFailure;
  try {
    const { runSocialPublish } = await import("@/lib/social/publish.server");
    const result = await runSocialPublish();
    if (result.due) console.log("Social publish", JSON.stringify(result));
    return Response.json({ ok: true, ...result });
  } catch (e) {
    console.error("Social publish run failed; will retry next run", e);
    return Response.json({ ok: false, error: e instanceof Error ? e.message : "failed" }, { status: 503 });
  }
}

export const Route = createFileRoute("/api/public/jobs/social-publish")({
  staticData: { sitemap: false },
  server: { handlers: { GET: run, POST: run } },
});
