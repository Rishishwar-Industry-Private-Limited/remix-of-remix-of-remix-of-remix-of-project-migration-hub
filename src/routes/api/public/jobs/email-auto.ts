import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { fillServerEnvAliases } from "@/lib/server-env";

/** Scheduled every couple of minutes: sends the automatic welcome email (Zoho Mail) for new forms/registrations. GET = Vercel Cron, POST = Lovable scheduler; both need the secret. */
async function run({ request }: { request: Request }) {
  fillServerEnvAliases(process.env as Record<string, string | undefined>);
  const authFailure = await authenticateCronRequest(request);
  if (authFailure) return authFailure;
  try {
    const { runEmailOutbox } = await import("@/lib/email/sender.server");
    const result = await runEmailOutbox();
    if (result.sent || result.failed) console.log("Welcome email", JSON.stringify(result));
    return Response.json({ ok: true, ...result });
  } catch (e) {
    console.error("Welcome email run failed; will retry next run", e);
    return Response.json({ ok: false, error: e instanceof Error ? e.message : "failed" }, { status: 503 });
  }
}

export const Route = createFileRoute("/api/public/jobs/email-auto")({
  staticData: { sitemap: false },
  server: { handlers: { GET: run, POST: run } },
});
