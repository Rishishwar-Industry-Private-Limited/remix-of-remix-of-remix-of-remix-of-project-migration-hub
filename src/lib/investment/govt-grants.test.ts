import { describe, expect, it } from 'vitest';
import { evaluateGrantEligibility, GOVT_SCHEMES, rankSchemes } from './govt-grants';

describe('govt grants & schemes eligibility matcher', () => {
  it('scores SISFS high for a DPIIT-registered early startup under 2 years old', () => {
    const sisfs = GOVT_SCHEMES.find(s => s.id === 'sisfs')!;
    const res = evaluateGrantEligibility({ entityKind: 'startup', stage: 'mvp', sector: 'AgriTech', dpiitRegistered: true, udyamRegistered: false, ageBand: 'under_2' }, sisfs);
    expect(res.fit).toBe('high');
    expect(res.score).toBe(100);
    expect(res.gaps).toHaveLength(0);
  });

  it('flags missing DPIIT and age limit gap for an older non-DPIIT startup on SISFS', () => {
    const sisfs = GOVT_SCHEMES.find(s => s.id === 'sisfs')!;
    const res = evaluateGrantEligibility({ entityKind: 'startup', stage: 'mvp', sector: 'SaaS', dpiitRegistered: false, udyamRegistered: false, ageBand: 'over_5' }, sisfs);
    expect(res.gaps.some(g => /DPIIT/i.test(g))).toBe(true);
    expect(res.gaps.some(g => /2 years/i.test(g))).toBe(true);
  });

  it('ranks CGTMSE and MSME schemes at the top for an established Udyam manufacturing business', () => {
    const ranked = rankSchemes({ entityKind: 'business', stage: 'manufacturing', sector: 'Manufacturing', dpiitRegistered: false, udyamRegistered: true, ageBand: '2_to_5' });
    expect(ranked[0]?.scheme.id === 'cgtmse' || ranked[0]?.scheme.id === 'msme_innovative').toBe(true);
    expect(ranked[0]?.fit).toBe('high');
  });
});