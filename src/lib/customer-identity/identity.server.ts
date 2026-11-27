import { supabaseAdmin } from '@/integrations/supabase/client.server';
import type { CustomerIdentityInput } from './schemas';

export class CustomerIdentityError extends Error {}

const friendly = (error: unknown) => {
  const message = error instanceof Error ? error.message : typeof error === 'object' && error && 'message' in error ? String(error.message) : String(error ?? '');
  const known = [
    'This customer has already submitted this form',
    'This mobile number has already been used',
    'This mobile was used for another applicant',
    'For another applicant on the same mobile',
    'A different applicant name is required',
    'This Aadhaar identity has already been used',
    'Enter a valid 10-digit Indian mobile number',
  ].find(prefix => message.includes(prefix));
  return new CustomerIdentityError(known ?? 'This form could not be checked right now. Please try again.');
};

export async function withCustomerIdentity<T>(formKey: string, input: CustomerIdentityInput, save: () => Promise<{ sourceId: string; value: T }>): Promise<T> {
  const { data: entry, error } = await supabaseAdmin.rpc('customer_form_reserve', {
    _form_key: formKey,
    _name: input.fullName,
    _email: input.email,
    _mobile: input.mobile,
    _for_someone_else: input.forSomeoneElse ?? false,
    _aadhaar: input.aadhaarNumber || '',
    _safe_profile: { city: input.city || null, organization: input.organization || null },
  });
  if (error || !entry) {
    if (error) console.error('customer_form_reserve', error.code, error.message);
    throw friendly(error ?? new Error('No reservation returned'));
  }
  let saved = false;
  try {
    const result = await save();
    saved = true;
    const { error: completeError } = await supabaseAdmin.rpc('customer_form_complete', { _entry: entry, _source_id: result.sourceId });
    if (completeError) throw completeError;
    return result.value;
  } catch (error) {
    if (!saved) await supabaseAdmin.rpc('customer_form_release', { _entry: entry }).then(() => undefined, () => undefined);
    if (saved) throw friendly(error);
    throw error;
  }
}
