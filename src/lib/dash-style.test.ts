import { describe, expect, it } from 'vitest';
import { dashStyles, nextQuickStyle, readDashStyle, usesReportCharts, usesTopMenu } from './dash-style';
describe('dashboard design styles', () => {
  it('offers the eleven designs with Classic first', () => expect([...dashStyles]).toEqual(['classic', 'insight', 'riloyd', 'gen', 'spatial', 'maximal', 'clay', 'glass', 'liquidmorph', 'liquid', 'special']));
  it('falls back to Classic for missing, unknown or removed designs', () => {
    expect(readDashStyle(null)).toBe('classic'); expect(readDashStyle('neon')).toBe('classic');
    for (const old of ['bright', 'clean', 'slate', 'pulse']) expect(readDashStyle(old)).toBe('classic');
  });
  it('keeps a saved choice of the four designs', () => { for (const s of dashStyles) expect(readDashStyle(s)).toBe(s); });
  it('only Insight moves the menu to the top and uses round charts', () => {
    expect(usesTopMenu('insight')).toBe(true); expect(usesReportCharts('insight')).toBe(true);
    for (const s of ['classic', 'riloyd', 'gen'] as const) { expect(usesTopMenu(s)).toBe(false); expect(usesReportCharts(s)).toBe(false); }
  });
  it('sidebar switch cycles Classic → Insight → Riloyd → Gen → Classic', () => {
    expect(nextQuickStyle('classic')).toBe('insight'); expect(nextQuickStyle('insight')).toBe('riloyd'); expect(nextQuickStyle('riloyd')).toBe('gen'); expect(nextQuickStyle('gen')).toBe('spatial'); expect(nextQuickStyle('liquid')).toBe('special'); expect(nextQuickStyle('special')).toBe('classic');
  });
});
