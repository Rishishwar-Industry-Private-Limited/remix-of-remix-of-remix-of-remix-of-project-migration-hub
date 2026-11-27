import { createFileRoute } from '@tanstack/react-router';
import type { SupabaseClient } from '@supabase/supabase-js';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';
import { fillServerEnvAliases } from '@/lib/server-env';
import { isMissingSetup } from '@/lib/care/work-time';

async function run({ request }: { request: Request }) {
  fillServerEnvAliases(process.env as Record<string, string | undefined>);
  const denied = await authenticateCronRequest(request);
  if (denied) return denied;
  let body: unknown;
  if (request.method === 'GET') body = { edition: new URL(request.url).searchParams.get('edition') };
  else try { body = await request.json(); } catch { return Response.json({ ok: false, error: 'Expected a JSON body' }, { status: 400 }); }
  const edition = body && typeof body === 'object' && 'edition' in body ? body.edition : undefined;
  if (edition !== 'evening' && edition !== 'night') return Response.json({ ok: false, error: 'edition must be evening or night' }, { status: 400 });
  try {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data, error } = await (supabaseAdmin as SupabaseClient).rpc('daily_work_reports_build', { _edition: edition });
    if (isMissingSetup(error)) return Response.json({ ok: true, skipped: true, setup: 'Apply the work-time reports SQL update first.' });
    if (error) throw error;
    const whatsapp = await sendReports(supabaseAdmin as SupabaseClient, edition).catch(e => { console.error('Work reports WhatsApp', e); return { sent: 0, failed: 0, skipped: true }; });
    return Response.json({ ok: true, edition, reports: data, whatsapp });
  } catch {
    return Response.json({ ok: false, error: 'Report generation is unavailable; retry the job.' }, { status: 503 });
  }
}
/** Sends each new report to the employee's verified WhatsApp number from the company WhatsApp (Admin → Integrations). */
async function sendReports(db: SupabaseClient, edition: 'evening' | 'night') {
  const { whatsappSenderReady, sendStaffWhatsApp } = await import('@/lib/whatsapp/send-text.server');
  if (!(await whatsappSenderReady())) return { sent: 0, failed: 0, skipped: true };
  const { reportMessage } = await import('@/lib/care/report-message');
  const day = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const { data: reports, error } = await db.from('daily_work_reports').select('id, user_id, summary').eq('day', day).eq('edition', edition).is('whatsapp_sent_at', null).limit(500);
  if (error) throw error;
  const ids = (reports ?? []).map(r => r.user_id as string);
  if (!ids.length) return { sent: 0, failed: 0 };
  const [{ data: phones }, { data: people }] = await Promise.all([
    db.from('staff_whatsapp_verifications').select('user_id, phone').in('user_id', ids).not('verified_at', 'is', null),
    db.from('profiles').select('id, display_name').in('id', ids),
  ]);
  const phoneOf = new Map((phones ?? []).map(p => [p.user_id as string, p.phone as string]));
  const nameOf = new Map((people ?? []).map(p => [p.id as string, (p.display_name as string | null) ?? '']));
  let sent = 0, failed = 0;
  for (const r of reports ?? []) {
    const phone = phoneOf.get(r.user_id as string);
    if (!phone) continue;
    const text = reportMessage(nameOf.get(r.user_id as string) ?? '', day, edition, (r.summary ?? {}) as Record<string, number>);
    const out = await sendStaffWhatsApp(phone, text, { kind: 'report', summary: text });
    if (out.ok) sent++; else failed++;
    await db.from('daily_work_reports').update(out.ok ? { whatsapp_sent_at: new Date().toISOString(), whatsapp_error: null } : { whatsapp_error: out.error.slice(0, 300) }).eq('id', r.id);
  }
  return { sent, failed };
}

export const Route = createFileRoute('/api/public/jobs/daily-work-reports')({
  staticData: { sitemap: false }, server: { handlers: { POST: run, GET: run } },
});
