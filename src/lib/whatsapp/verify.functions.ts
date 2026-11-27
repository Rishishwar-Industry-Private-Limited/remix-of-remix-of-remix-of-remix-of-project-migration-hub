import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { canSendCode, checkCode, CODE_MINUTES, codeText, mustVerify, type VerifyRow } from './verify';

const missing = (e: { code?: string } | null) => !!e && ['42P01', 'PGRST205'].includes(e.code ?? '');
const istDay = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
async function hash(uid: string, code: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${uid}:${code}`));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
}
type Ctx = { supabase: { rpc: (fn: 'has_role', a: { _user_id: string; _role: 'admin' }) => PromiseLike<{ data: unknown }> }; userId: string };
const isAdmin = async (c: Ctx) => (await c.supabase.rpc('has_role', { _user_id: c.userId, _role: 'admin' })).data === true;
async function readRow(uid: string) {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data, error } = await supabaseAdmin.from('staff_whatsapp_verifications' as never).select('phone, verified_at, code_hash, code_expires_at, tries, sends_today, last_sent_at, sends_day').eq('user_id', uid).maybeSingle();
  if (missing(error)) return { setupReady: false, row: null };
  if (error) throw new Error('WhatsApp check is unavailable right now.');
  return { setupReady: true, row: data as VerifyRow | null };
}

/** Does this signed-in staff member still need to verify their WhatsApp number? */
export const myWhatsAppCheck = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { whatsappSenderReady } = await import('./send-text.server');
  const [admin, senderReady, { setupReady, row }] = await Promise.all([isAdmin(context as unknown as Ctx), whatsappSenderReady(), readRow(context.userId)]);
  return { needed: mustVerify({ isAdmin: admin, senderReady, setupReady, row }), phone: row?.phone ? `•••• ${row.phone.slice(-4)}` : '' };
});

export const sendWhatsAppCode = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ phone: z.string().trim().min(10).max(16).regex(/^\+?[0-9 -]+$/) }).parse(v))
  .handler(async ({ context, data }) => {
    const { normalizeWhatsAppNumber } = await import('@/lib/share/whatsapp-chat');
    const phone = normalizeWhatsAppNumber(data.phone);
    if (!phone) throw new Error('Enter a valid WhatsApp number with country code, e.g. +91 98765 43210.');
    const { row } = await readRow(context.userId);
    const today = istDay();
    const allowed = canSendCode(row, today); if (!allowed.ok) throw new Error(allowed.reason);
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, '0');
    const { sendStaffWhatsApp } = await import('./send-text.server');
    const sent = await sendStaffWhatsApp(phone, codeText(code), { kind: 'code', code });
    if (!sent.ok) { console.error('WhatsApp code send failed', sent.error); throw new Error('The code could not be sent on WhatsApp. Check the number, or ask Admin to check WhatsApp in Integrations.'); }
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const now = new Date().toISOString();
    const { error } = await supabaseAdmin.from('staff_whatsapp_verifications' as never).upsert({
      user_id: context.userId, phone, code_hash: await hash(context.userId, code), code_expires_at: new Date(Date.now() + CODE_MINUTES * 60e3).toISOString(), tries: 0,
      sends_today: row?.sends_day === today ? row.sends_today + 1 : 1, sends_day: today, last_sent_at: now, verified_at: null, updated_at: now,
    } as never, { onConflict: 'user_id' });
    if (error) throw new Error('The code could not be saved. Please try again.');
    return { sentTo: `•••• ${phone.slice(-4)}` };
  });

export const confirmWhatsAppCode = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code.') }).parse(v))
  .handler(async ({ context, data }) => {
    const { row } = await readRow(context.userId);
    const result = checkCode(row, await hash(context.userId, data.code));
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const table = supabaseAdmin.from('staff_whatsapp_verifications' as never);
    if (result === 'ok') {
      const { error } = await table.update({ verified_at: new Date().toISOString(), code_hash: null, code_expires_at: null, tries: 0, updated_at: new Date().toISOString() } as never).eq('user_id', context.userId);
      if (error) throw new Error('Could not save. Please try again.');
      // The verified number (kept in this table) is where the daily work reports go.
      return { ok: true as const };
    }
    if (result === 'wrong') await table.update({ tries: (row?.tries ?? 0) + 1 } as never).eq('user_id', context.userId);
    throw new Error(result === 'expired' ? 'This code has expired. Ask for a new one.' : result === 'locked' ? 'Too many wrong tries. Ask for a new code.' : result === 'none' ? 'Ask for a code first.' : 'Wrong code. Please check WhatsApp and try again.');
  });
