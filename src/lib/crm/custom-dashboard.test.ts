import { describe, expect, it } from 'vitest';
import { DEFAULT_WIDGETS, layoutRows, moveWidget, normalizeWidgets, opensCustomOnLogin, toggleWidget, widgetsForRole } from './custom-dashboard';

describe('customize dashboard', () => {
  const all = widgetsForRole('BDE', true);
  it('starts with the default cards when nothing is saved', () => {
    expect(normalizeWidgets(null, all)).toEqual(DEFAULT_WIDGETS);
  });
  it('keeps the saved order and drops unknown or repeated cards', () => {
    expect(normalizeWidgets(['charts', 'nope', 'revenue', 'charts'], all)).toEqual(['charts', 'revenue']);
  });
  it('a saved empty layout stays empty', () => {
    expect(normalizeWidgets([], all)).toEqual([]);
  });
  it('hides cards the role cannot use', () => {
    expect(widgetsForRole('admin', true)).not.toContain('salary-target');
    expect(widgetsForRole('support', false)).not.toContain('leaderboard');
    expect(widgetsForRole('BDE', false)).not.toContain('team-revenue');
  });
  it('adds, removes and moves cards', () => {
    expect(toggleWidget(['revenue'], 'charts')).toEqual(['revenue', 'charts']);
    expect(toggleWidget(['revenue', 'charts'], 'revenue')).toEqual(['charts']);
    expect(moveWidget(['a' as never, 'revenue', 'charts'], 'charts', -1)).toEqual(['a', 'charts', 'revenue']);
    expect(moveWidget(['revenue', 'charts'], 'revenue', -1)).toEqual(['revenue', 'charts']);
  });
  it('puts up to three small cards side by side', () => {
    expect(layoutRows(['team-revenue', 'revenue', 'highlights', 'kpis', 'revenue' as never])).toEqual([['team-revenue', 'revenue', 'highlights'], ['kpis'], ['revenue']]);
  });
  it('opens on login only when switched on and no other page was asked for', () => {
    expect(opensCustomOnLogin(true, 'overview', '')).toBe(true);
    expect(opensCustomOnLogin(false, 'overview', '')).toBe(false);
    expect(opensCustomOnLogin(true, 'pipeline', '')).toBe(false);
    expect(opensCustomOnLogin(true, 'overview', 'claims')).toBe(false);
  });
});
