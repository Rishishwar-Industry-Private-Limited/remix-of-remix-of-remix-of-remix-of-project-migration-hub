import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import type { z } from 'zod';
import type { enquirySchema } from '@/lib/submission-schemas';
import { limitSubmission } from '@/lib/submissions.server';
import { supabaseAdmin } from '@/integrations/supabase/client.server';

export async function salesCoordinatorCode(client: SupabaseClient<Database>, userId: string) {
  const { data: role, error } = await client.rpc('crm_role');
  if (error || !['admin','sales','SSM','SM','ASM','BDM','BDE','JBDE'].includes(role ?? '')) throw new Error('Sales access required.');
  const { data: profile } = await client.from('crm_employee_profiles').select('employee_code').eq('user_id', userId).maybeSingle();
  if (!profile?.employee_code) throw new Error('Ask Admin to complete your employee code before submitting customer forms.');
  return profile.employee_code;
}

export async function saveServiceEnquiry(data: z.infer<typeof enquirySchema>) {
  await limitSubmission(data.email);
  const { withCustomerIdentity } = await import('@/lib/customer-identity/identity.server');
  return withCustomerIdentity('service-enquiry', { fullName: data.name, email: data.email, mobile: data.phone, forSomeoneElse: data.forSomeoneElse, aadhaarNumber: data.aadhaarNumber, organization: data.industry }, async () => {
    const { data: saved, error } = await supabaseAdmin.from('contact_submissions').insert({ name: data.name, email: data.email, phone: data.phone, service: data.service, industry: data.industry, message: data.message, coordinator_code: data.coordinatorCode || null, enquiry_kind: 'service' }).select('id,ack_number').single();
    if (error || !saved) throw new Error('Your service enquiry could not be saved. Please try again.');
    const { data: lead } = await supabaseAdmin.from('crm_leads').select('id').eq('source', 'enquiry').eq('source_id', saved.id).single();
    const { data: ticket } = lead ? await supabaseAdmin.from('customer_tickets').select('ticket_code').eq('enquiry_lead_id', lead.id).single() : { data: null };
    return { sourceId: saved.id, value: { ackNumber: saved.ack_number, ticketCode: ticket?.ticket_code ?? '' } };
  });
}