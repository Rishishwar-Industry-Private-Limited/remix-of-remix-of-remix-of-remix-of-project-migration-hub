import { createFileRoute } from '@tanstack/react-router';
import { fillServerEnvAliases } from '@/lib/server-env';

/** LinkedIn login comes back here after "Connect LinkedIn"; the signed state proves who started it. */
export const Route = createFileRoute('/api/public/social/oauth/linkedin')({
  staticData: { sitemap: false },
  server: { handlers: { GET: async ({ request }) => {
    fillServerEnvAliases(process.env as Record<string, string | undefined>);
    const { finishConnect } = await import('@/lib/social/oauth.server');
    return Response.redirect(await finishConnect('linkedin_social', request), 302);
  } } },
});
