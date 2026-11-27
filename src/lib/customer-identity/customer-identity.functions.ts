import { createServerFn } from '@tanstack/react-start';
import { customerAutofillSchema, type CustomerAutofill } from './schemas';

/** Exact email + mobile match; returns only general profile fields, never contacts, Aadhaar, payment or documents. */
export const lookupCustomerAutofill = createServerFn({ method: 'POST' })
  .inputValidator((input: unknown) => customerAutofillSchema.parse(input))
  .handler(async ({ data }) => {
    const { limitSubmission } = await import('../submissions.server');
    await limitSubmission('customer-autofill', { ipOnly: true, failOpen: true });
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: profile, error } = await supabaseAdmin.rpc('customer_form_autofill', { _email: data.email, _mobile: data.mobile });
    if (error) return null;
    return (profile ?? null) as CustomerAutofill | null;
  });
