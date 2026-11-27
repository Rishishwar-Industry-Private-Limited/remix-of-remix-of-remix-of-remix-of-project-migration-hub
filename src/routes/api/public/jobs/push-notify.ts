import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { fillServerEnvAliases } from "@/lib/server-env";

/** Scheduled every minute: sends new bell notifications to phones/laptops that switched them on. GET = Vercel Cron, POST = Lovable scheduler; both need the secret. */
async function run({ request }: { request: Request }) {
  fillServerEnvAliases(process.env as Record<string, string | undefined>);
  const authFailure = await authenticateCronRequest(request);
  if (authFailure) return authFailure;
  try {
    const { runPushOutbox } = await import("@/lib/push/sender.server");
    const result = await runPushOutbox();
    if (result.sent || result.failed) console.log("Phone notifications", JSON.stringify(result));
    return Response.json({ ok: true, ...result });
  } catch (e) {
    console.error("Phone notification run failed; will retry next run", e);
    return Response.json({ ok: false, error: e instanceof Error ? e.message : "failed" }, { status: 503 });
  }
}

export const Route = createFileRoute("/api/public/jobs/push-notify")({
  staticData: { sitemap: false },
  server: { handlers: { GET: run, POST: run } },
});
