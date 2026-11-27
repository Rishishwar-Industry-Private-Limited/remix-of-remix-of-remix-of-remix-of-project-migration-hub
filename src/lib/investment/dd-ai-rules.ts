import { z } from 'zod';

export const DD_RISK_LEVELS = ['low', 'medium', 'high', 'critical'] as const;
export type DdRiskLevel = (typeof DD_RISK_LEVELS)[number];

export const ddNotesInputSchema = z.object({
  startupName: z.string().trim().min(2, 'Enter startup name').max(160),
  category: z.string().trim().min(2).max(60).default('business'),
  notes: z.string().trim().min(20, 'Enter at least 20 characters of due diligence notes').max(8000),
});

export const ddRiskFlagSchema = z.object({
  area: z.string().min(1).max(120),
  severity: z.enum(DD_RISK_LEVELS),
  detail: z.string().min(1).max(400),
});

export const ddRiskSummarySchema = z.object({
  overallRisk: z.enum(DD_RISK_LEVELS),
  executiveSummary: z.string().min(1).max(1200),
  riskFlags: z.array(ddRiskFlagSchema).min(1).max(8),
  nextSteps: z.array(z.string().min(1).max(300)).min(1).max(8),
});

export type DdRiskSummary = z.infer<typeof ddRiskSummarySchema>;

export const DD_RISK_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['overallRisk', 'executiveSummary', 'riskFlags', 'nextSteps'],
  properties: {
    overallRisk: { type: 'string', enum: [...DD_RISK_LEVELS] },
    executiveSummary: { type: 'string' },
    riskFlags: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['area', 'severity', 'detail'],
        properties: {
          area: { type: 'string' },
          severity: { type: 'string', enum: [...DD_RISK_LEVELS] },
          detail: { type: 'string' },
        },
      },
    },
    nextSteps: {
      type: 'array',
      items: { type: 'string' },
    },
  },
} as const;

export function formatDdRiskFlags(result: DdRiskSummary): string {
  return result.riskFlags
    .map((f) => `[${f.severity.toUpperCase()}] ${f.area}: ${f.detail}`)
    .join(' | ');
}

export function formatDdSummaryWithSteps(result: DdRiskSummary): string {
  const steps = result.nextSteps.map((s, i) => `${i + 1}. ${s}`).join(' ');
  return `${result.executiveSummary} Next steps: ${steps}`;
}