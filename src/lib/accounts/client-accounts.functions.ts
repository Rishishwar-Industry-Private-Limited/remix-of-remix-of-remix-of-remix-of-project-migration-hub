import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { mayCreateClientAccounts, signupTypes } from '@/lib/auth/signup-types';
import { parseInvestmentAmount } from '@/lib/auth/investment-amount';

/** A Sales team member creates a startup/investor/mentor/... account. The account is mapped to them with setup approved,
 *  but portal access still waits for Administrator approval (same rule as self sign-up). */
export const createClientAccount = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    type: z.enum(signupTypes), fullName: z.string().trim().min(2).max(120), email: z.string().trim().email().max(254),
    phone: z.string().trim().max(20).optional(),
    investmentAmount: z.number().finite().positive().optional(),
  }).parse(v))
  .handler(async ({ context, data }) => {
    const ctx = context as unknown as { supabase: SupabaseClient; userId: string };
    const investmentAmount = parseInvestmentAmount(data.type, data.investmentAmount);
    const { data: role } = await ctx.supabase.rpc('crm_role');
    if (!mayCreateClientAccounts(typeof role === 'string' ? role : null)) throw new Error('Only the Sales team can create these accounts.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const admin = supabaseAdmin as unknown as SupabaseClient;
    const { ensureLogin, findUserByEmail } = await import('./logins.server');
    if (await findUserByEmail(admin, data.email)) throw new Error('An account with this email already exists.');
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    const password = `Rl${Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')}7`;
    const r = await ensureLogin(admin, { email: data.email, fullName: data.fullName, setup: { verify: true, password }, actorId: ctx.userId, purpose: 'user' });
    const { error } = await admin.from('account_signup_requests').upsert({
      user_id: r.userId, email: data.email.toLowerCase(), user_type: data.type, full_name: data.fullName, phone: data.phone || null,
      mapped_staff_id: ctx.userId, staff_status: 'approved', staff_decided_at: new Date().toISOString(), admin_status: 'pending',
      investment_amount: investmentAmount,
    }, { onConflict: 'user_id' });
    if (error) throw new Error('Account created, but the approval request could not be saved. Please tell the Administrator.');
    return { email: data.email, password };
  });
