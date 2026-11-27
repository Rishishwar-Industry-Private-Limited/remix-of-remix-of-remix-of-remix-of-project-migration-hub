import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { SALARY_RULES_ACCESS_FACTS, advisorQuestionProblem, canAskSalaryAdvisor } from './salary-access';

/** Admin only: every change to the sales salary rules, newest first, with the changer's name/email. */
export const getSalaryRulesHistory = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: admin } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
  if (!admin) throw new Error('Only the admin can see the salary rules history.');
  const { data, error } = await context.supabase.from('audit_logs').select('id,actor_id,created_at,details').eq('action', 'sales_salary_rules').order('created_at', { ascending: false }).limit(200);
  if (error) throw new Error('The history could not be loaded.');
  const ids = [...new Set((data ?? []).map(r => r.actor_id).filter((x): x is string => Boolean(x)))];
  const names: Record<string, string> = {};
  if (ids.length) {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    await Promise.all(ids.map(async id => {
      const { data: u } = await supabaseAdmin.auth.admin.getUserById(id);
      const meta = (u.user?.user_metadata ?? {}) as Record<string, unknown>;
      names[id] = [meta['full_name'] ?? meta['name'], u.user?.email].filter(Boolean).join(' · ') || 'Unknown user';
    }));
  }
  return (data ?? []).map(r => ({ id: r.id as string, at: r.created_at as string, by: r.actor_id ? names[r.actor_id] ?? 'Unknown user' : 'System', details: JSON.stringify(r.details ?? {}) }));
});

/** Admin and HR: ask the AI who can read or change the sales salary rules. Nothing is stored. */
export const askSalaryRulesAdvisor = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ question: z.string() }).parse(v))
  .handler(async ({ context, data }): Promise<{ answer: string | null; error: string | null }> => {
    const problem = advisorQuestionProblem(data.question); if (problem) return { answer: null, error: problem };
    const [{ data: admin }, { data: hr }] = await Promise.all([
      context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' }),
      context.supabase.rpc('hr_staff'),
    ]);
    if (!canAskSalaryAdvisor({ admin: Boolean(admin), hr: Boolean(hr) })) throw new Error('Only Admin and HR staff can use this.');
    const { generateResponse, GatewayError } = await import('@lovable.dev/ai-gateway');
    try {
      const r = await generateResponse({
        model: 'openai/gpt-5-mini',
        instructions: `You explain who can access the RILOYD sales salary rules to Admin and HR staff. Answer only from these facts; if the facts do not cover the question, say so plainly. Be short (under 150 words), clear and friendly. Reply in the same language as the question (Hindi, Hinglish or English).\n\nFacts:\n- ${SALARY_RULES_ACCESS_FACTS.join('\n- ')}`,
        input: data.question.trim(),
      });
      const text = r.output.flatMap(i => i.type === 'message' ? i.content : []).map(p => p.type === 'output_text' ? p.text : '').join('').trim();
      return text ? { answer: text, error: null } : { answer: null, error: 'No answer came back. Please try again.' };
    } catch (err) {
      if (err instanceof GatewayError) {
        if (err.code === 'payment_required') return { answer: null, error: 'AI credits have run out. Please add credits and try again.' };
        if (err.code === 'rate_limited') return { answer: null, error: 'Too many AI requests right now. Please wait a minute.' };
      }
      console.error('salary advisor failed', err);
      return { answer: null, error: 'The AI helper is unavailable right now. Please try again later.' };
    }
  });
