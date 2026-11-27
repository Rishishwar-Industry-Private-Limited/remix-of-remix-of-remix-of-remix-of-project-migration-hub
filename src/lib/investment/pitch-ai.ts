import { z } from 'zod';

export const pitchDimensionSchema = z.object({
  problemClarity: z.number().int().min(0).max(10),
  solutionFit: z.number().int().min(0).max(10),
  marketOpportunity: z.number().int().min(0).max(10),
  businessModel: z.number().int().min(0).max(10),
  tractionProof: z.number().int().min(0).max(10),
  teamAndAsk: z.number().int().min(0).max(10),
});

export const pitchAiReviewSchema = z.object({
  overallScore: z.number().int().min(0).max(100),
  readinessBand: z.enum(['investor_ready', 'needs_refinement', 'early_draft']),
  dimensions: pitchDimensionSchema,
  summary: z.string().min(1).max(1200),
  strengths: z.array(z.string().min(1).max(260)).max(6),
  gaps: z.array(z.string().min(1).max(260)).max(6),
  improvements: z.array(z.string().min(1).max(260)).max(6),
  aiDetection: z.object({
    aiLikelihoodPct: z.number().int().min(0).max(100),
    verdict: z.enum(['likely_human', 'mixed_or_ai_assisted', 'likely_ai_generated']),
    confidence: z.enum(['low', 'medium', 'high']),
    signals: z.array(z.string().min(1).max(260)).max(6),
    authenticityAdvice: z.string().min(1).max(500),
  }),
});

export type PitchAiReview = z.infer<typeof pitchAiReviewSchema>;

export const PITCH_DIMENSION_LABELS: { key: keyof PitchAiReview['dimensions']; label: string }[] = [
  { key: 'problemClarity', label: 'Problem clarity' },
  { key: 'solutionFit', label: 'Solution & differentiation' },
  { key: 'marketOpportunity', label: 'Market opportunity' },
  { key: 'businessModel', label: 'Business model' },
  { key: 'tractionProof', label: 'Traction & evidence' },
  { key: 'teamAndAsk', label: 'Team & funding ask' },
];

export const PITCH_AI_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['overallScore', 'readinessBand', 'dimensions', 'summary', 'strengths', 'gaps', 'improvements', 'aiDetection'],
  properties: {
    overallScore: { type: 'integer', minimum: 0, maximum: 100 },
    readinessBand: { type: 'string', enum: ['investor_ready', 'needs_refinement', 'early_draft'] },
    dimensions: {
      type: 'object',
      additionalProperties: false,
      required: ['problemClarity', 'solutionFit', 'marketOpportunity', 'businessModel', 'tractionProof', 'teamAndAsk'],
      properties: {
        problemClarity: { type: 'integer', minimum: 0, maximum: 10 },
        solutionFit: { type: 'integer', minimum: 0, maximum: 10 },
        marketOpportunity: { type: 'integer', minimum: 0, maximum: 10 },
        businessModel: { type: 'integer', minimum: 0, maximum: 10 },
        tractionProof: { type: 'integer', minimum: 0, maximum: 10 },
        teamAndAsk: { type: 'integer', minimum: 0, maximum: 10 },
      },
    },
    summary: { type: 'string' },
    strengths: { type: 'array', items: { type: 'string' } },
    gaps: { type: 'array', items: { type: 'string' } },
    improvements: { type: 'array', items: { type: 'string' } },
    aiDetection: {
      type: 'object',
      additionalProperties: false,
      required: ['aiLikelihoodPct', 'verdict', 'confidence', 'signals', 'authenticityAdvice'],
      properties: {
        aiLikelihoodPct: { type: 'integer', minimum: 0, maximum: 100 },
        verdict: { type: 'string', enum: ['likely_human', 'mixed_or_ai_assisted', 'likely_ai_generated'] },
        confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
        signals: { type: 'array', items: { type: 'string' } },
        authenticityAdvice: { type: 'string' },
      },
    },
  },
} as const;

/** Derives a consistent readiness band from a 0–100 score. */
export function scoreBand(score: number): PitchAiReview['readinessBand'] {
  if (score >= 75) return 'investor_ready';
  if (score >= 50) return 'needs_refinement';
  return 'early_draft';
}

export function bandMeta(band: PitchAiReview['readinessBand']): { label: string; tone: 'success' | 'warning' | 'danger' } {
  if (band === 'investor_ready') return { label: 'Investor ready', tone: 'success' };
  if (band === 'needs_refinement') return { label: 'Needs refinement', tone: 'warning' };
  return { label: 'Early draft', tone: 'danger' };
}

export function aiVerdictMeta(verdict: PitchAiReview['aiDetection']['verdict']): { label: string; tone: 'success' | 'warning' | 'danger' } {
  if (verdict === 'likely_human') return { label: 'Likely human-written', tone: 'success' };
  if (verdict === 'mixed_or_ai_assisted') return { label: 'Mixed / AI-assisted', tone: 'warning' };
  return { label: 'High AI-writing signals', tone: 'danger' };
}

/** Assembles interactive pitch slides into a clean review text and enforces minimum content length. */
export function formatPitchSlides(input: {
  startupName?: string | null | undefined;
  stage?: string | null | undefined;
  industry?: string | null | undefined;
  slides: Record<string, string | undefined>;
}): string {
  const entries = Object.entries(input.slides)
    .map(([k, v]) => [k.replaceAll('_', ' ').trim(), (v ?? '').trim()] as const)
    .filter(([, v]) => v.length > 0);
  const body = entries.map(([k, v]) => `${k.toUpperCase()}:\n${v}`).join('\n\n');
  if (body.length < 80) return '';
  const meta = [
    input.startupName ? `Startup: ${input.startupName}` : '',
    input.stage ? `Stage: ${input.stage}` : '',
    input.industry ? `Industry: ${input.industry}` : '',
  ].filter(Boolean).join(' | ');
  return `${meta ? `${meta}\n\n` : ''}${body}`.slice(0, 18_000);
}