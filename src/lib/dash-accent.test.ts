import { describe, expect, it } from 'vitest';
import { accentVars, contrast, darkVariant, luminance, readAccent, textOn } from './dash-accent';
describe('custom dashboard colour', () => {
  it('accepts only #rrggbb colours; anything else falls back to the design colour', () => {
    expect(readAccent('#1D4ED8')).toBe('#1d4ed8');
    expect(readAccent(null)).toBeNull(); expect(readAccent('red')).toBeNull(); expect(readAccent('#fff')).toBeNull(); expect(readAccent('#12345g')).toBeNull();
  });
  it('puts white text on dark colours and dark text on light colours', () => { expect(textOn('#1d4ed8')).toBe('#ffffff'); expect(textOn('#facc15')).toBe('#111827'); });
  it('makes a lighter colour for Dark mode that stands out on a dark screen', () => {
    const d = darkVariant('#1d4ed8'); expect(luminance(d)).toBeGreaterThanOrEqual(0.3); expect(contrast(d, '#1a1d24')).toBeGreaterThan(4.5);
  });
  it('keeps an already light colour as it is in Dark mode', () => expect(darkVariant('#facc15')).toBe('#facc15'));
  it('gives the page all four colour values', () => expect(accentVars('#b3261e')).toEqual({ '--dash-accent': '#b3261e', '--dash-accent-fg': '#ffffff', '--dash-accent-dark': darkVariant('#b3261e'), '--dash-accent-dark-fg': textOn(darkVariant('#b3261e')) }));
});
