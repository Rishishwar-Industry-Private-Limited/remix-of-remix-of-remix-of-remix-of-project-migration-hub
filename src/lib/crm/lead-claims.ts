import { z } from 'zod';

/** Mirrors `crm_claim_proof_access` / `lead_claim_verifier` in the database. */
export type ClaimViewer = { userId: string; isAdmin: boolean; isSupport: boolean };
export function canOpenClaimProof(viewer: ClaimViewer, claim: { claimantId: string; proofPath: string | null }): boolean {
  if (!claim.proofPath) return false;
  return claim.claimantId === viewer.userId || viewer.isAdmin || viewer.isSupport;
}
export function canDecideClaim(viewer: ClaimViewer): boolean { return viewer.isAdmin || viewer.isSupport; }
/** Proof files must live in the claimant's own folder. */
export function isOwnProofPath(userId: string, path: string): boolean { return path.startsWith(`claims/${userId}/`) && !path.includes('..'); }

export const claimAssessmentSchema = z.object({
  recommendation: z.enum(['approve', 'reject', 'need_more_proof']),
  confidence: z.enum(['high', 'medium', 'low']),
  summary: z.string(),
  strengths: z.array(z.string()),
  concerns: z.array(z.string()),
  checkBeforeDeciding: z.array(z.string()),
});
export type ClaimAssessment = z.infer<typeof claimAssessmentSchema>;
export const claimAssessmentJsonSchema = {
  type: 'object', additionalProperties: false,
  required: ['recommendation', 'confidence', 'summary', 'strengths', 'concerns', 'checkBeforeDeciding'],
  properties: {
    recommendation: { type: 'string', enum: ['approve', 'reject', 'need_more_proof'] },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    summary: { type: 'string' },
    strengths: { type: 'array', items: { type: 'string' } },
    concerns: { type: 'array', items: { type: 'string' } },
    checkBeforeDeciding: { type: 'array', items: { type: 'string' } },
  },
} as const;

/** One unassigned lead as shown in the claim table (display fields only). */
export type ClaimableLead = { id: string; name: string; mobile: string; references: string[]; created_at: string; source: string; coordinator: { name: string; phone: string } | null };

export function shapeClaimableLead(lead: { id: string; title: string; created_at: string; source: string }, customer: { full_name: string | null; phone: string | null } | null,
  references: (string | null | undefined)[], coordinator: ClaimableLead['coordinator']): ClaimableLead {
  return { id: lead.id, name: (customer?.full_name ?? '').trim() || lead.title, mobile: (customer?.phone ?? '').trim(),
    references: [...new Set(references.map(r => (r ?? '').trim()).filter(Boolean))], created_at: lead.created_at, source: lead.source, coordinator };
}

/** Search by name, mobile (digits, any formatting), transaction ID / UTR, coordinator or source. */
export function filterClaimableLeads(leads: readonly ClaimableLead[], search: string): ClaimableLead[] {
  const q = search.trim().toLowerCase();
  if (!q) return [...leads];
  const digits = q.replace(/\D/g, '');
  const phoneQuery = digits.length > 0 && /^[+\d\s().-]+$/.test(q);
  return leads.filter(l => [l.name, l.mobile, ...l.references, l.coordinator?.name ?? '', l.coordinator?.phone ?? '', l.source].some(v => v.toLowerCase().includes(q))
    || (phoneQuery && [l.mobile, l.coordinator?.phone ?? ''].some(p => p.replace(/\D/g, '').includes(digits))));
}
