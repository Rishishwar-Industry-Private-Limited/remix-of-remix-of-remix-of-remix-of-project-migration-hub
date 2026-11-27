import { z } from 'zod';

/** One Sales person Support can forward an enquiry to (safe profile fields only, no salary or customer contacts). */
export const salesCandidateSchema = z.object({
  userId: z.string().uuid(),
  name: z.string(),
  role: z.string(),
  openLeads: z.number(),
  wonLeads: z.number(),
  rotationCount: z.number(),
  wonServices: z.array(z.string()),
});
export type SalesCandidate = z.infer<typeof salesCandidateSchema>;

export const salesCandidatesSchema = z.object({
  currentOwner: z.object({ userId: z.string().uuid(), name: z.string().nullable() }).nullable(),
  candidates: z.array(salesCandidateSchema),
});
export type SalesCandidates = z.infer<typeof salesCandidatesSchema>;

export const MAX_PROFILE_NOTE = 300;
export const MAX_AI_CANDIDATES = 40;

/** Short labels (S1, S2…) the model answers with, so it can never return an unknown person. */
export function candidateLabel(index: number) { return `S${index + 1}`; }

export function resolveRecommendation(label: string, candidates: readonly SalesCandidate[]) {
  const match = /^S(\d+)$/.exec(label.trim());
  if (!match) return null;
  return candidates[Number(match[1]) - 1] ?? null;
}

export type AssignmentMethod = 'existing_owner' | 'rotation' | 'ai_suggested' | 'manual';

/** How the Sales owner was decided, as reported for the enquiry-flow analytics. */
export function assignmentMethod(serverAssignment: string | undefined, chosenId: string, suggestedId: string): AssignmentMethod {
  if (serverAssignment === 'existing_owner') return 'existing_owner';
  if (!chosenId || serverAssignment === 'rotation') return 'rotation';
  return chosenId === suggestedId ? 'ai_suggested' : 'manual';
}

export const recommendationJsonSchema = {
  type: 'object', additionalProperties: false, required: ['candidate', 'rationale'],
  properties: { candidate: { type: 'string' }, rationale: { type: 'string' } },
} as const;
