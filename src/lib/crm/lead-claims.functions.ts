import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { claimAssessmentJsonSchema, claimAssessmentSchema, shapeClaimableLead, type ClaimAssessment, type ClaimableLead } from './lead-claims';
import type { SupabaseClient } from '@supabase/supabase-js';

/** Opens a claim proof: the database checks access and writes the audit entry first. */
export const openClaimProof = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ claimId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    const { data: path, error } = await context.supabase.rpc('crm_claim_proof_access', { _claim: data.claimId });
    if (error || !path) throw new Error('You cannot open this proof file.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: signed, error: e2 } = await supabaseAdmin.storage.from('crm-docs').createSignedUrl(path, 120);
    if (e2 || !signed) throw new Error('The file could not be opened.');
    return { url: signed.signedUrl };
  });

const INSTRUCTIONS = `You help RILOYD's Admin/Support decide whether a sales employee (BDE/BDM) should be given an unassigned lead they have claimed.
You get the lead's basic details (title, source, when it arrived), the claimant's written reason, whether a proof file is attached, the claimant's earlier claim record, and how many others claimed the same lead.
Return a recommendation (approve, reject, need_more_proof), confidence, a 1-2 sentence summary, strengths, concerns, and concrete things the reviewer should check in the proof before deciding.
Rules: you cannot see the proof file itself — never claim it proves anything; judge only the written reason and facts given. Prefer need_more_proof when the reason is vague. Flag claims made long after the lead arrived without explanation, or several competing claims. Be brief and neutral.`;

export const assessLeadClaim = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ claimId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }): Promise<{ result: ClaimAssessment | null; error: string | null }> => {
    const { data: ok } = await context.supabase.rpc('lead_claim_verifier');
    if (!ok) throw new Error('Only Admin or Support can use this.');
    const { data: c } = await context.supabase.from('crm_lead_claims').select('*').eq('id', data.claimId).maybeSingle();
    if (!c) throw new Error('Claim not found.');
    const [{ data: leads }, { data: history }] = await Promise.all([
      context.supabase.rpc('crm_unassigned_leads_for_claim'),
      context.supabase.from('crm_lead_claims').select('id, lead_id, claimant_id, status').or(`claimant_id.eq.${c.claimant_id},lead_id.eq.${c.lead_id}`),
    ]);
    const lead = (leads ?? []).find(l => l.id === c.lead_id);
    const mine = (history ?? []).filter(h => h.claimant_id === c.claimant_id && h.id !== c.id);
    // No names, phones or emails are sent to the AI.
    const input = {
      lead: lead ? { title: lead.title, source: lead.source, arrivedAt: lead.created_at } : 'already assigned or not listed',
      claimedAt: c.created_at, reason: c.proof_note.slice(0, 2000), proofFileAttached: !!c.proof_path,
      claimantHistory: { approved: mine.filter(h => h.status === 'approved').length, rejected: mine.filter(h => h.status === 'rejected').length, pending: mine.filter(h => h.status === 'pending').length },
      otherClaimsOnThisLead: (history ?? []).filter(h => h.lead_id === c.lead_id && h.id !== c.id && h.status === 'pending').length,
    };
    const { streamResponse, GatewayError } = await import('@lovable.dev/ai-gateway');
    try {
      const stream = await streamResponse({
        model: 'openai/gpt-6-astra', instructions: INSTRUCTIONS, input: JSON.stringify(input), reasoning: { effort: 'low' },
        text: { format: { type: 'json_schema', name: 'claim_assessment', strict: true, schema: claimAssessmentJsonSchema } },
      });
      let text = ''; let bad = false;
      for await (const ev of stream) {
        if (ev.type === 'response.output_text.delta') text += ev.delta;
        if (ev.type === 'response.refusal.delta' || ev.type === 'response.incomplete') bad = true;
      }
      if (bad || !text) return { result: null, error: 'The AI answer was incomplete. Please try again.' };
      const parsed = claimAssessmentSchema.safeParse(JSON.parse(text));
      return parsed.success ? { result: parsed.data, error: null } : { result: null, error: 'The AI answer could not be read.' };
    } catch (err) {
      if (err instanceof GatewayError) {
        console.error('Claim AI failed', err.code, err.httpStatus);
        if (err.code === 'payment_required') return { result: null, error: 'AI credits have run out.' };
        if (err.code === 'rate_limited') return { result: null, error: 'Too many AI requests. Please wait a minute.' };
      } else console.error('Claim AI failed', err);
      return { result: null, error: 'The AI helper is unavailable right now.' };
    }
  });

/**
 * Unassigned leads for the claim table with name, mobile, transaction IDs, date and coordinator.
 * The caller-scoped RPC decides which leads may be seen; only those ids are enriched with the service client.
 */
export const listClaimableLeads = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ClaimableLead[]> => {
    const { data: allowed, error } = await context.supabase.rpc('crm_unassigned_leads_for_claim');
    if (error) throw new Error('Unassigned leads could not be loaded.');
    const ids = [...new Set((allowed ?? []).map(l => l.id))];
    if (!ids.length) return [];
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const db = supabaseAdmin as unknown as SupabaseClient;
    const { leadCoordinators } = await import('./lead-coordinators.server');
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const out = new Map<string, ClaimableLead>();
    for (let i = 0; i < ids.length; i += 100) {
      const batch = ids.slice(i, i + 100);
      const { data: leadRows, error: le } = await db.from('crm_leads').select('id,title,created_at,source,source_id,customer_id,referral_code').in('id', batch);
      if (le) throw new Error('Unassigned leads could not be loaded.');
      const leads = (leadRows ?? []) as { id: string; title: string; created_at: string; source: string; source_id: string | null; customer_id: string; referral_code: string | null }[];
      if (!leads.length) continue;
      const sourceIds = [...new Set(leads.flatMap(l => l.source_id && uuid.test(l.source_id) ? [l.source_id] : []))];
      const eduIds = [...new Set(leads.flatMap(l => l.source === 'education' && l.source_id && uuid.test(l.source_id) ? [l.source_id] : []))];
      const empty = { data: [] as Record<string, string | null>[], error: null };
      const [customers, payments, education, collections, coordinators] = await Promise.all([
        db.from('crm_customers').select('id,full_name,phone').in('id', [...new Set(leads.map(l => l.customer_id))]),
        sourceIds.length ? db.from('programme_payments').select('application_id,provider_reference,bank_reference').in('application_id', sourceIds) : Promise.resolve(empty),
        eduIds.length ? db.from('education_support_registrations').select('id,payment_reference,payment_bank_reference').in('id', eduIds) : Promise.resolve(empty),
        db.from('crm_collections').select('lead_id,reference,bank_reference').in('lead_id', batch),
        leadCoordinators(db, leads).catch(() => ({} as Record<string, { name: string; phone: string }>)),
      ]);
      const cust = new Map(((customers.data ?? []) as { id: string; full_name: string | null; phone: string | null }[]).map(c => [c.id, c]));
      const pay = (payments.data ?? []) as { application_id: string | null; provider_reference: string | null; bank_reference: string | null }[];
      const edu = (education.data ?? []) as { id: string; payment_reference: string | null; payment_bank_reference: string | null }[];
      const col = (collections.data ?? []) as { lead_id: string; reference: string | null; bank_reference: string | null }[];
      for (const l of leads) {
        const e = l.source === 'education' ? edu.find(r => r.id === l.source_id) : undefined;
        out.set(l.id, shapeClaimableLead(l, cust.get(l.customer_id) ?? null, [
          ...(l.source !== 'education' ? pay.filter(p => p.application_id === l.source_id).flatMap(p => [p.provider_reference, p.bank_reference]) : []),
          e?.payment_reference, e?.payment_bank_reference,
          ...col.filter(c => c.lead_id === l.id).flatMap(c => [c.reference, c.bank_reference]),
        ], coordinators[l.id] ?? null));
      }
    }
    return ids.flatMap(id => out.get(id) ?? []);
  });
