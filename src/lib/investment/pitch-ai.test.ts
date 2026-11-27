import { describe, expect, it } from 'vitest';
import { aiVerdictMeta, bandMeta, formatPitchSlides, pitchAiReviewSchema, scoreBand } from './pitch-ai';

describe('pitch deck AI scoring and AI detection rules', () => {
  it('maps score thresholds to readiness bands consistently', () => {
    expect(scoreBand(82)).toBe('investor_ready');
    expect(scoreBand(62)).toBe('needs_refinement');
    expect(scoreBand(40)).toBe('early_draft');
    expect(bandMeta('investor_ready').tone).toBe('success');
  });

  it('maps AI detection verdicts to user-friendly labels', () => {
    expect(aiVerdictMeta('likely_human').tone).toBe('success');
    expect(aiVerdictMeta('mixed_or_ai_assisted').tone).toBe('warning');
    expect(aiVerdictMeta('likely_ai_generated').tone).toBe('danger');
  });

  it('rejects empty or too-short slide decks before calling AI', () => {
    expect(formatPitchSlides({ slides: { problem: 'Too short' } })).toBe('');
    const ok = formatPitchSlides({
      startupName: 'KisanFresh',
      stage: 'Early stage',
      industry: 'AgriTech',
      slides: {
        problem: 'Small dairy farmers lose 18% of milk value every week because cold-chain chilling centres are 25 km away.',
        solution: 'Solar micro-chillers installed at village collection points with pay-per-litre IoT telemetry.',
      },
    });
    expect(ok).toContain('Startup: KisanFresh');
    expect(ok).toContain('PROBLEM:');
  });

  it('validates structured AI scoring and detection responses', () => {
    const sample = pitchAiReviewSchema.parse({
      overallScore: 78,
      readinessBand: 'investor_ready',
      dimensions: { problemClarity: 8, solutionFit: 8, marketOpportunity: 7, businessModel: 8, tractionProof: 7, teamAndAsk: 8 },
      summary: 'Strong problem focus with concrete village pilot numbers.',
      strengths: ['Clear local pain point'],
      gaps: ['Unit economics payback period missing'],
      improvements: ['Add 18-month cashflow projection'],
      aiDetection: {
        aiLikelihoodPct: 22,
        verdict: 'likely_human',
        confidence: 'medium',
        signals: ['Specific village distance and spoilage figures'],
        authenticityAdvice: 'Verify pilot invoices during RM due diligence.',
      },
    });
    expect(sample.overallScore).toBe(78);
    expect(sample.aiDetection.verdict).toBe('likely_human');
  });
});