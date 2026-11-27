import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { buildPrompt, filterActions, inputSchema, outputJsonSchema, outputSchema, redactSensitive, type Answer } from './rules';

export const askPortalAssistant = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => inputSchema.parse(input))
  .handler(async ({ context, data }): Promise<Answer> => {
    const { streamResponse, GatewayError } = await import('@lovable.dev/ai-gateway');
    const fallback = (reply: string): Answer => ({ reply, actions: [] });
    try {
      const db = context.supabase;
      const userId = context.userId;
      const snapshot: Record<string, unknown> = {};
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      snapshot['dateIndia'] = day;
      const start = new Date(`${day}T00:00:00+05:30`);
      const end = new Date(start.getTime() + 86400000);
      // Every part fails independently. No service-role client and no contact fields.
      await Promise.all([
        (async () => { try {
          const r = await db.from('crm_tasks').select('id', { count: 'exact', head: true }).eq('owner_id', userId).eq('status', 'open').eq('due_date', day);
          if (!r.error && r.count !== null) snapshot['openTasksDueToday'] = r.count;
        } catch { /* optional table */ } })(),
        (async () => { try {
          const r = await db.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', userId).is('read_at', null).gte('created_at', start.toISOString()).lt('created_at', end.toISOString());
          if (!r.error && r.count !== null) snapshot['unreadNotificationsToday'] = r.count;
        } catch { /* optional table */ } })(),
        ...['new', 'contacted', 'qualified', 'proposal', 'won', 'lost'].map(stage => (async () => { try {
          const r = await db.from('crm_leads').select('id', { count: 'exact', head: true }).eq('owner_id', userId).eq('stage', stage);
          if (!r.error && r.count !== null) snapshot[`myLeads_${stage}`] = r.count;
        } catch { /* optional table */ } })()),
      ]);
      const stream = await streamResponse({
        model: 'openai/gpt-6-astra', reasoning: { effort: 'low' },
        instructions: buildPrompt(data, snapshot),
        input: JSON.stringify(data.messages.map(m => ({ ...m, content: redactSensitive(m.content) }))),
        text: { format: { type: 'json_schema', name: 'portal_assistant', strict: true, schema: outputJsonSchema } },
      });
      let text = ''; let refused = false; let incomplete = false;
      for await (const event of stream) {
        if (event.type === 'response.output_text.delta') { text += event.delta; if (text.length > 16000) return fallback('That answer was too long. Please ask a smaller question.'); }
        if (event.type === 'response.refusal.delta' || event.type === 'response.refusal.done') refused = true;
        if (event.type === 'response.incomplete') incomplete = true;
      }
      if (refused) return fallback('I cannot help with that request. Try asking how to use a dashboard section.');
      if (incomplete || !text) return fallback('The answer was incomplete. Please try again.');
      const result = outputSchema.safeParse(JSON.parse(text));
      if (!result.success) return fallback('I could not read that answer. Please try again.');
      return { reply: redactSensitive(result.data.reply), actions: filterActions(result.data.actions, data.menu) };
    } catch (error) {
      if (error instanceof GatewayError) {
        if (error.code === 'payment_required') return fallback('AI credits have run out. Ask an administrator to add credits.');
        if (error.code === 'rate_limited') return fallback('The AI is busy. Please wait a minute and try again.');
        if (error.code === 'permission_denied') return fallback('AI access is not available for this workspace. Please contact an administrator.');
      }
      return fallback('The assistant is unavailable right now. Please try again, or open Help Centre.');
    }
  });
