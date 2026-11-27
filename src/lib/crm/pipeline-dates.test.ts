import { describe, expect, it } from 'vitest';
import { inRange, presetRange } from './pipeline-dates';
describe('pipeline date filter', () => {
  it('works out the preset ranges', () => {
    expect(presetRange('yesterday', '2026-11-21')).toEqual({ from: '2026-11-20', to: '2026-11-20' });
    expect(presetRange('week', '2026-11-21')).toEqual({ from: '2026-11-16', to: '2026-11-21' });
    expect(presetRange('month', '2026-11-21')).toEqual({ from: '2026-11-01', to: '2026-11-21' });
  });
  it('uses the India date of the lead', () => {
    const rows = [{ created_at: '2026-11-20T19:00:00Z' }, { created_at: '2026-11-20T10:00:00Z' }];
    expect(inRange(rows, { from: '2026-11-21', to: '2026-11-21' })).toEqual([rows[0]]);
  });
});
