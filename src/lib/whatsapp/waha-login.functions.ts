import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

/** Admin only: log the company WhatsApp into the WAHA server by QR, check it, or log out. Keys stay on the server. */
export const wahaLogin = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ action: z.enum(['status', 'start', 'logout']) }).parse(v))
  .handler(async ({ context, data }): Promise<{ state: string; qr: string | null; number: string | null; message: string | null }> => {
    const { data: admin } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
    if (!admin) throw new Error('Only an admin can log WhatsApp in.');
    const { integrationCredentials } = await import('@/lib/integrations/store.server');
    const c = await integrationCredentials('whatsapp_waha').catch(() => null);
    if (!c?.['base_url'] || !c['api_key']) return { state: 'NOT_SET_UP', qr: null, number: null, message: null };
    const base = c['base_url'].replace(/\/+$/, ''); const session = encodeURIComponent(c['session'] || 'default');
    const call = (path: string, init?: RequestInit) => fetch(`${base}${path}`, { ...init, headers: { 'X-Api-Key': c['api_key']!, Accept: 'application/json', 'Content-Type': 'application/json', ...(init?.headers ?? {}) }, signal: AbortSignal.timeout(8000) });
    try {
      if (data.action === 'start') {
        let r = await call(`/api/sessions/${session}/start`, { method: 'POST' });
        if (r.status === 404) r = await call('/api/sessions', { method: 'POST', body: JSON.stringify({ name: decodeURIComponent(session), start: true }) });
        if (!r.ok && r.status !== 422) return { state: 'FAILED', qr: null, number: null, message: `WAHA said ${r.status}` };
        await new Promise(res => setTimeout(res, 1500));
      }
      if (data.action === 'logout') await call(`/api/sessions/${session}/logout`, { method: 'POST' });
      const s = await call(`/api/sessions/${session}`);
      if (s.status === 404) return { state: 'NOT_FOUND', qr: null, number: null, message: null };
      if (!s.ok) return { state: 'UNREACHABLE', qr: null, number: null, message: `WAHA said ${s.status}` };
      const info = await s.json() as { status?: string; me?: { id?: string; pushName?: string } | null };
      const state = info.status ?? 'STOPPED';
      let qr: string | null = null;
      if (state === 'SCAN_QR_CODE') {
        const q = await call(`/api/${session}/auth/qr?format=image`);
        if (q.ok) { const j = await q.json() as { mimetype?: string; data?: string }; if (j.data) qr = `data:${j.mimetype || 'image/png'};base64,${j.data}`; }
      }
      const number = info.me?.id ? `+${info.me.id.split('@')[0]}${info.me.pushName ? ` (${info.me.pushName})` : ''}` : null;
      return { state, qr, number, message: null };
    } catch (e) {
      console.error('WAHA login check failed', e instanceof Error ? e.message : e);
      return { state: 'UNREACHABLE', qr: null, number: null, message: null };
    }
  });
