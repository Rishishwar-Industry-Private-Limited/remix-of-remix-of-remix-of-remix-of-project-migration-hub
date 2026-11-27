import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { emailHtml, isValidEmail, STAFF_DAILY_EMAIL_LIMIT, underDailyLimit } from './auto';

/** Whether the company Zoho mailbox is connected and whether this person may send from it (staff and employees only). */
export const emailStatus = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: staff } = await context.supabase.rpc('hr_workforce_member');
    const { zohoMailCreds } = await import('./sender.server');
    const c = await zohoMailCreds().catch(() => null);
    return { connected: !!c, from: c?.['from_address'] ?? '', canSend: !!staff };
  });

/** Staff email from the company mailbox. Server checks the sender is staff, the address, and the daily limit; every send is logged. */
export const sendStaffEmail = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ to: z.string().trim().max(254), subject: z.string().trim().min(1).max(200), body: z.string().trim().min(1).max(5000), template: z.string().max(40).default('') }).parse(i))
  .handler(async ({ context, data }) => {
    if (!isValidEmail(data.to)) throw new Error('Enter a valid email address.');
    const { data: staff } = await context.supabase.rpc('hr_workforce_member');
    if (!staff) throw new Error('Only staff can send from the company mailbox.');
    const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
    const since = new Date(); since.setHours(0, 0, 0, 0);
    const { count } = await db.from('email_sent_log').select('id', { count: 'exact', head: true }).eq('sent_by', context.userId).eq('status', 'sent').gte('created_at', since.toISOString());
    if (!underDailyLimit(count ?? 0)) throw new Error(`Daily limit reached (${STAFF_DAILY_EMAIL_LIMIT} emails). Try again tomorrow.`);
    const { zohoMailCreds, zohoSendMail } = await import('./sender.server');
    const creds = await zohoMailCreds();
    if (!creds) throw new Error('The company mailbox is not connected yet. Admin → Integrations → Zoho Mail.');
    try {
      const id = await zohoSendMail(creds, { to: data.to, subject: data.subject, html: emailHtml(data.body) });
      await db.from('email_sent_log').insert({ sent_by: context.userId, to_email: data.to.toLowerCase(), subject: data.subject, template: data.template, status: 'sent', provider_message_id: id });
      return { ok: true as const };
    } catch (e) {
      const msg = e instanceof Error ? e.message.slice(0, 300) : 'Send failed';
      await db.from('email_sent_log').insert({ sent_by: context.userId, to_email: data.to.toLowerCase(), subject: data.subject, template: data.template, status: 'failed', error: msg });
      console.error('Staff email failed', msg);
      throw new Error(`Email not sent: ${msg}`);
    }
  });
