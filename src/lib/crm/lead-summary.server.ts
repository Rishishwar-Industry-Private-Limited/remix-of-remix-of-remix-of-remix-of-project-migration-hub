// Server-only: AI summary + priority for CRM leads, saved in crm_lead_ai_summaries and shown on lead cards.
import { AUTO_SUMMARY_DAYS, LEAD_SUMMARY_INSTRUCTIONS, MAX_SUMMARY_ATTEMPTS, leadSummaryInput, leadSummaryJsonSchema, leadSummaryResultSchema, type LeadFacts, type LeadSummaryResult } from './lead-summary';
import { leadPaymentStates, payStateLabel, type PayEntry } from './lead-payment';
import { isSetupMissing } from '@/lib/setup-missing';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

const MODEL = 'openai/gpt-6-astra'; // owner chose to keep Astra for CRM AI
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type LeadRow = { id: string; title: string; source: string; source_id: string | null; stage: string; amount: number; created_at: string; referral_code: string | null; notes: string; customer_id: string };

async function admin() { return (await import('@/integrations/supabase/client.server')).supabaseAdmin; }

async function factsFor(lead: LeadRow): Promise<LeadFacts> {
  const db = await admin();
  const [cust, acts, cols] = await Promise.all([
    db.from('crm_customers').select('full_name, company').eq('id', lead.customer_id).maybeSingle(),
    db.from('crm_activities').select('kind, body, created_at').eq('lead_id', lead.id).order('created_at', { ascending: false }).limit(5),
    db.from('crm_collections').select('status, reference').eq('lead_id', lead.id),
  ]);
  const entries: PayEntry[] = (cols.data ?? []).map(c => ({ lead_id: lead.id, status: c.status, reference: c.reference }));
  if (lead.source_id && uuid.test(lead.source_id)) {
    if (lead.source === 'education') {
      const { data } = await db.from('education_support_registrations').select('payment_status, payment_reference').eq('id', lead.source_id).maybeSingle();
      if (data) entries.push({ lead_id: lead.id, status: data.payment_status, reference: data.payment_reference });
    } else {
      const { data } = await db.from('programme_payments').select('status, provider_reference').eq('application_id', lead.source_id);
      for (const r of data ?? []) entries.push({ lead_id: lead.id, status: r.status, reference: r.provider_reference });
    }
  }
  return {
    title: lead.title, source: lead.source, stage: lead.stage, amount: Number(lead.amount) || 0, createdAt: lead.created_at, referralCode: lead.referral_code,
    notes: lead.notes ?? '', customerName: cust.data?.full_name ?? '', company: cust.data?.company ?? '',
    paymentState: payStateLabel[leadPaymentStates(entries)[lead.id] ?? 'none'], activities: acts.data ?? [],
  };
}

async function askAi(facts: LeadFacts): Promise<{ ok: true; result: LeadSummaryResult } | { ok: false; error: string; stop?: boolean }> {
  const { generateResponse, GatewayError } = await import('@lovable.dev/ai-gateway');
  try {
    const res = await generateResponse({
      model: MODEL, instructions: LEAD_SUMMARY_INSTRUCTIONS, reasoning: { effort: 'low' },
      input: JSON.stringify(leadSummaryInput(facts)),
      text: { format: { type: 'json_schema', name: 'lead_summary', strict: true, schema: leadSummaryJsonSchema } },
    });
    const text = res.output.flatMap(item => item.type === 'message' ? item.content : []).map(part => part.type === 'output_text' ? part.text : '').join('');
    if (!text) return { ok: false, error: 'The AI answer was empty.' };
    const parsed = leadSummaryResultSchema.safeParse(JSON.parse(text));
    return parsed.success ? { ok: true, result: parsed.data } : { ok: false, error: 'The AI answer could not be read.' };
  } catch (err) {
    if (err instanceof GatewayError) {
      console.error('Lead summary failed', err.code, err.httpStatus);
      if (err.code === 'payment_required') return { ok: false, error: 'AI credits have run out.', stop: true };
      if (err.code === 'rate_limited') return { ok: false, error: 'Too many AI requests right now.', stop: true };
      if (err.httpStatus === 403) return { ok: false, error: 'The AI model is not allowed for this workspace right now.', stop: true };
      return { ok: false, error: 'The AI helper is unavailable right now.' };
    }
    console.error('Lead summary failed', err);
    return { ok: false, error: 'The AI helper could not process this lead.' };
  }
}

async function save(leadId: string, outcome: Awaited<ReturnType<typeof askAi>>, attempts: number) {
  const db = await admin(); const now = new Date().toISOString();
  let error: { message: string } | null = null;
  if (outcome.ok) {
    const row: Database['public']['Tables']['crm_lead_ai_summaries']['Insert'] = { lead_id: leadId, status: 'done', summary: outcome.result.summary, priority: outcome.result.priority, reason: outcome.result.reason, next_step: outcome.result.nextStep, model: MODEL, error: '', attempts, updated_at: now };
    ({ error } = await db.from('crm_lead_ai_summaries').upsert(row, { onConflict: 'lead_id' }));
  } else {
    // A failed refresh keeps an earlier good summary on screen; only a lead with none is marked failed.
    const prev = await db.from('crm_lead_ai_summaries').select('status').eq('lead_id', leadId).maybeSingle();
    if (prev.data?.status === 'done') ({ error } = await db.from('crm_lead_ai_summaries').update({ error: outcome.error.slice(0, 300), attempts, updated_at: now }).eq('lead_id', leadId));
    else ({ error } = await db.from('crm_lead_ai_summaries').upsert({ lead_id: leadId, status: 'failed', error: outcome.error.slice(0, 300), attempts, updated_at: now }, { onConflict: 'lead_id' }));
  }
  if (error) throw new Error(isSetupMissing(error) ? 'AI lead summaries are not set up in the database yet.' : `Summary could not be saved: ${error.message}`);
}

const LEAD_COLS = 'id, title, source, source_id, stage, amount, created_at, referral_code, notes, customer_id';

/** Scheduled every couple of minutes: summarises new leads (last few days) that have no summary yet. */
export async function runLeadSummaries(batch = 8) {
  const db = await admin();
  const since = new Date(Date.now() - AUTO_SUMMARY_DAYS * 86_400_000).toISOString();
  const leads = await db.from('crm_leads').select(LEAD_COLS).gte('created_at', since).order('created_at', { ascending: false }).limit(300);
  if (leads.error) throw leads.error;
  if (!leads.data.length) return { checked: 0, done: 0, failed: 0 };
  const have = await db.from('crm_lead_ai_summaries').select('lead_id, status, attempts, updated_at').in('lead_id', leads.data.map(l => l.id));
  if (have.error) { if (isSetupMissing(have.error)) return { setupMissing: true, checked: 0, done: 0, failed: 0 }; throw have.error; }
  const known = new Map(have.data.map(h => [h.lead_id, h]));
  const retryAfter = Date.now() - 10 * 60_000;
  const todo = (leads.data as LeadRow[]).filter(l => {
    const h = known.get(l.id); if (!h) return true;
    return h.status === 'failed' && h.attempts < MAX_SUMMARY_ATTEMPTS && new Date(h.updated_at).getTime() < retryAfter;
  }).slice(0, batch);
  let done = 0, failed = 0;
  for (const lead of todo) {
    const outcome = await askAi(await factsFor(lead));
    await save(lead.id, outcome, (known.get(lead.id)?.attempts ?? 0) + 1);
    if (outcome.ok) done++; else { failed++; if (outcome.stop) break; } // credits/limits: stop and try next run
  }
  return { checked: leads.data.length, done, failed };
}

/** "AI summary" button: the caller must be able to see the lead under their own access rules. */
export async function summariseVisibleLead(userClient: SupabaseClient<Database>, leadId: string) {
  const { data: lead, error } = await userClient.from('crm_leads').select(LEAD_COLS).eq('id', leadId).maybeSingle();
  if (error) throw new Error('Lead could not be loaded. Please try again.');
  if (!lead) throw new Error('Lead not found or not yours.');
  const db = await admin();
  const prev = await db.from('crm_lead_ai_summaries').select('attempts').eq('lead_id', leadId).maybeSingle();
  const outcome = await askAi(await factsFor(lead));
  await save(leadId, outcome, (prev.data?.attempts ?? 0) + 1);
  if (!outcome.ok) throw new Error(outcome.error);
  return outcome.result;
}
