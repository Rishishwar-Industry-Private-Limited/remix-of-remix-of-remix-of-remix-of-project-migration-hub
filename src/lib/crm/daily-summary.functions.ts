import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { teamIdsOf } from "./hierarchy";
import { buildDailyStats, canSeeDailySummary, dailySummaryJsonSchema, dailySummaryResultSchema, type DailyStats, type DailySummaryResult } from "./daily-summary";

const INSTRUCTIONS = `You write a short daily collections briefing for a RILOYD sales manager (amounts in Indian Rupees).
You get today's team collection totals: verified (confirmed by Accounts), unverified (waiting for Accounts), rejected, payment modes, yesterday's verified total, and per-seller totals by first name.
Return: headline (max 10 words), summary (2-3 short sentences using only the given numbers; mention top seller and how many sellers have not collected if teamSize > activeSellers), action (one concrete thing the manager should do today).
Write in simple Hinglish (Hindi in Roman letters mixed with English). Never invent numbers, targets or names. If nothing was collected, say so plainly and suggest follow-ups.`;

type Out = { stats: DailyStats | null; result: DailySummaryResult | null; error: string | null };

export const getDailyCollectionSummary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ withAi: z.boolean() }).parse(input))
  .handler(async ({ context, data }): Promise<Out> => {
    const { data: role } = await context.supabase.rpc("crm_role");
    if (!canSeeDailySummary(role as string | null)) throw new Error("Only sales managers can see the team summary.");
    const fmt = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
    const today = fmt(new Date()); const yesterday = fmt(new Date(Date.now() - 86400000));
    // All reads go through the manager's own access rules.
    const [{ data: members }, { data: profiles }, { data: rows }] = await Promise.all([
      context.supabase.from("crm_memberships").select("user_id, role, manager_id, active"),
      context.supabase.from("crm_employee_profiles").select("user_id, full_name"),
      context.supabase.from("crm_collections").select("owner_id, amount, status, mode, collected_on").gte("collected_on", yesterday),
    ]);
    const all = members ?? [];
    const ids = role === "admin" ? all.map(m => m.user_id) : teamIdsOf(context.userId, all as never);
    const first = (id: string) => ((profiles ?? []).find(p => p.user_id === id)?.full_name ?? "Member").split(/\s+/)[0] || "Member";
    const team = ids.map(id => ({ id, name: first(id), role: all.find(m => m.user_id === id)?.role ?? "" }));
    const stats = buildDailyStats(rows ?? [], today, yesterday, team);
    if (!data.withAi) return { stats, result: null, error: null };

    const { streamResponse, GatewayError } = await import("@lovable.dev/ai-gateway");
    try {
      const stream = await streamResponse({
        model: "openai/gpt-6-astra",
        instructions: INSTRUCTIONS,
        input: JSON.stringify({ ...stats, members: stats.members.slice(0, 15) }),
        reasoning: { effort: "low" },
        text: { format: { type: "json_schema", name: "daily_collection_summary", strict: true, schema: dailySummaryJsonSchema } },
      });
      let text = "";
      for await (const event of stream) if (event.type === "response.output_text.delta") text += event.delta;
      if (!text) return { stats, result: null, error: "The AI answer was empty. Please try again." };
      const parsed = dailySummaryResultSchema.safeParse(JSON.parse(text));
      if (!parsed.success) return { stats, result: null, error: "The AI answer could not be read. Please try again." };
      return { stats, result: parsed.data, error: null };
    } catch (err) {
      if (err instanceof GatewayError) {
        console.error("Daily summary AI failed", err.code, err.httpStatus);
        if (err.code === "payment_required") return { stats, result: null, error: "AI credits have run out. Please add credits and try again." };
        if (err.code === "rate_limited") return { stats, result: null, error: "Too many AI requests right now. Please wait a minute." };
        return { stats, result: null, error: "The AI summary is unavailable right now. Numbers above are still correct." };
      }
      console.error("Daily summary AI failed", err);
      return { stats, result: null, error: "The AI summary could not be made." };
    }
  });
