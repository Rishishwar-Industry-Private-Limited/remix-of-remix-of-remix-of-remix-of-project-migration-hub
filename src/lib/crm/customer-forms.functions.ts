import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { enquirySchema, validateRegistration } from '@/lib/submission-schemas';
import { customerCategories, serviceEnquiryNames } from './enquiry-routing';

const serviceSchema = enquirySchema.extend({ service: z.enum(serviceEnquiryNames) });

export const submitServiceEnquiry = createServerFn({ method: 'POST' })
  .inputValidator((data: unknown) => serviceSchema.parse(data))
  .handler(async ({ data }) => {
    const { saveServiceEnquiry } = await import('./customer-forms.server');
    return saveServiceEnquiry(data);
  });

export const submitSalesServiceEnquiry = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => serviceSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { salesCoordinatorCode, saveServiceEnquiry } = await import('./customer-forms.server');
    const coordinatorCode = await salesCoordinatorCode(context.supabase, context.userId);
    return saveServiceEnquiry({ ...data, coordinatorCode });
  });

export const submitSalesRegistration = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => {
    if (!(data instanceof FormData)) throw new Error('Invalid customer form.');
    return data;
  })
  .handler(async ({ data, context }) => {
    const parsed = validateRegistration(data);
    if (!customerCategories.some(c => c === parsed.category)) throw new Error('This programme is not part of customer intake.');
    const { salesCoordinatorCode } = await import('./customer-forms.server');
    const coordinatorCode = await salesCoordinatorCode(context.supabase, context.userId);
    const { storeRegistration } = await import('@/lib/submissions.server');
    return storeRegistration({ ...parsed, coordinatorCode });
  });