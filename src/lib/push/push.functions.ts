import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

/** Public VAPID key a device needs to subscribe; signed-in staff only. */
export const getPushPublicKey = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { vapidKeys } = await import('./sender.server');
    try { return { publicKey: (await vapidKeys()).publicKey }; }
    catch (e) {
      console.error('Push key unavailable', e);
      throw new Error(e instanceof Error && /not set up/.test(e.message) ? e.message : 'Phone notifications are not available right now.');
    }
  });

export const sendTestPush = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { sendTestPushTo } = await import('./sender.server');
    return sendTestPushTo(context.userId);
  });
