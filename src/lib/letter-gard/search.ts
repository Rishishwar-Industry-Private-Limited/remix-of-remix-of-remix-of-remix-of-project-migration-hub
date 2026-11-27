import { z } from "zod";
import { salaryBreakup } from "@/lib/hr/offer-letter";
import { safeCoachText } from "@/lib/crm/call-coach";
import { offerSnapshotSchema } from "./offers";
import type { LetterRecord } from "./rules";
export function safeOfferQuery(query: string, letters: LetterRecord[]) {
  let text = safeCoachText(query);
  for (const l of letters)
    for (const name of [
      l.party,
      l.offer_snapshot?.form["manager"],
      l.offer_snapshot?.form["name"],
    ]) {
      if (name)
        for (const word of name.split(/\s+/).filter((w) => w.length > 1))
          text = text.replace(
            new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"),
            "[person]",
          );
    }
  return text;
}
export function offerModelContext(l: LetterRecord, index: number) {
  const s = offerSnapshotSchema.parse(l.offer_snapshot),
    b = salaryBreakup(s.gross);
  const fields: Record<string, string> = {};
  // Never send employee/manager identity, address or contact information.
  for (const key of [
    "job_title",
    "date",
    "joining",
    "valid_until",
    "employment_type",
    "working_days",
    "working_hours",
    "monthly_target",
    "incentive",
    "kpi_min",
    "incentive_extra",
    "incentive_total",
    "kpi_leads",
    "kpi_reach",
    "kpi_engagement",
    "kpi_followers",
    "kpi_cpl",
  ]) {
    const value = s.form[key];
    if (value) fields[key] = safeCoachText(value).slice(0, 300);
  }
  return {
    label: `L${index + 1}`,
    template: s.template_id,
    status: l.status,
    issue_date: l.issue_date,
    terms: fields,
    salary: { monthly_gross: b.gross, monthly_net: b.net, deduction: b.deduction, breakup: b.rows },
  };
}
export const offerSearchAnswerSchema = z.object({
  matches: z
    .array(
      z.object({ label: z.string().regex(/^L[1-9]\d*$/), summary: z.string().min(1).max(1500) }),
    )
    .max(10),
});
export const offerSearchJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["matches"],
  properties: {
    matches: {
      type: "array",
      maxItems: 10,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["label", "summary"],
        properties: { label: { type: "string" }, summary: { type: "string" } },
      },
    },
  },
} as const;
export function resolveOfferMatches(answer: unknown, letters: LetterRecord[]) {
  const parsed = offerSearchAnswerSchema.parse(answer);
  const seen = new Set<string>();
  return parsed.matches.flatMap((m) => {
    const l = letters[Number(m.label.slice(1)) - 1];
    if (!l || seen.has(l.id)) return [];
    seen.add(l.id);
    return [
      {
        id: l.id,
        name: l.party,
        title: l.title,
        status: l.status,
        letter_number: l.letter_number,
        summary: m.summary,
      },
    ];
  });
}
