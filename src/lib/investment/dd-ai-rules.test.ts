import { describe, expect, it } from 'vitest';
import {
  ddNotesInputSchema,
  ddRiskSummarySchema,
  formatDdRiskFlags,
  formatDdSummaryWithSteps,
} from './dd-ai-rules';

describe('RM due diligence AI rules', () => {
  it('rejects too-short due diligence notes and missing startup name', () => {
    expect(ddNotesInputSchema.safeParse({ startupName: '', category: 'financial', notes: 'short' }).success).toBe(false);
    expect(
      ddNotesInputSchema.safeParse({
        startupName: 'ABC Technologies',
        category: 'financial',
        notes: 'Audited FY25 financials pending GST reconciliation and founder cap table verification.',
      }).success,
    ).toBe(true);
  });

  it('validates and formats structured risk summary and next steps', () => {
    const parsed = ddRiskSummarySchema.parse({
      overallRisk: 'high',
      executiveSummary: 'GST filings and cap table records need verification before circulation.',
      riskFlags: [
        { area: 'Tax compliance', severity: 'high', detail: 'FY25 GST reconciliation is pending.' },
        { area: 'Cap table', severity: 'medium', detail: 'Angel note conversion terms are unsigned.' },
      ],
      nextSteps: ['Request signed cap table from founders', 'Verify GST returns with Finance'],
    });

    expect(formatDdRiskFlags(parsed)).toBe(
      '[HIGH] Tax compliance: FY25 GST reconciliation is pending. | [MEDIUM] Cap table: Angel note conversion terms are unsigned.',
    );
    expect(formatDdSummaryWithSteps(parsed)).toContain('1. Request signed cap table from founders');
    expect(formatDdSummaryWithSteps(parsed)).toContain('2. Verify GST returns with Finance');
  });
});