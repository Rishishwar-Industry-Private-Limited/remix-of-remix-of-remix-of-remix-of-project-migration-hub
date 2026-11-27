import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { marketingContactAccess, referralReviewSchema } from './contact-referrals';
import { isSetupMissing } from './setup-missing';

// App contact sharing was removed (owner's decision, 24 Nov 2026): no new contacts are collected.
// Marketing can still review contacts shared earlier.
export const getContactReferrals = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth]).handler(async ({ context }) => {
    const { data: staff, error: accessError } = await context.supabase.rpc('mkt_is_staff');
    if (!marketingContactAccess(staff, Boolean(accessError))) throw new Error('Marketing access required.');
    const { data, error } = await context.supabase.from('mkt_contact_referrals').select('*').order('created_at', { ascending: false }).limit(500);
    if (error) {
      if (isSetupMissing(error)) return { rows: [], setupMissing: true };
      throw new Error('Contact referrals could not be loaded.');
    }
    return { rows: data ?? [], setupMissing: false };
  });

export const reviewContactReferral = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth]).inputValidator((input: unknown) => referralReviewSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: staff, error: accessError } = await context.supabase.rpc('mkt_is_staff');
    if (!marketingContactAccess(staff, Boolean(accessError))) throw new Error('Marketing access required.');
    const { data: updated, error } = await context.supabase.from('mkt_contact_referrals').update({ status: data.status, team_note: data.note }).eq('id', data.id).select('id').maybeSingle();
    if (error || !updated) throw new Error('Contact review could not be saved.');
    return { saved: true };
  });
