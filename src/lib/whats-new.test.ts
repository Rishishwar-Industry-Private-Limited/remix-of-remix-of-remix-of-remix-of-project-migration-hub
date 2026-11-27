import { describe, expect, it } from 'vitest';
import { activeUpdates, newItemKeys, unseenUpdates, type AppUpdate } from './whats-new';

const list: AppUpdate[] = [
  { id: 'a', date: '2026-11-19', title: 'A', body: '', dashboards: ['crm'], items: ['team'] },
  { id: 'b', date: '2026-11-01', title: 'B', body: '', dashboards: ['crm'], items: ['pipeline'] },
  { id: 'c', date: '2026-11-18', title: 'C', body: '', dashboards: ['*'], items: [] },
  { id: 'd', date: '2026-11-19', title: 'D', body: '', dashboards: ['admin'], items: ['crm-control'] },
];

describe("what's new alerts", () => {
  it('shows only updates for this dashboard (or every dashboard) from the last 14 days', () => {
    expect(activeUpdates(list, 'crm', '2026-11-19').map(u => u.id)).toEqual(['a', 'c']);
  });
  it('an update is no longer new after 14 days', () => {
    expect(activeUpdates(list, 'crm', '2026-12-03').map(u => u.id)).toEqual([]);
  });
  it('alerts only for updates not seen yet', () => {
    expect(unseenUpdates(list, 'crm', new Set(['a']), '2026-11-19').map(u => u.id)).toEqual(['c']);
  });
  it('tags a menu item "New" until it is opened', () => {
    expect([...newItemKeys(list, 'admin', new Set(), '2026-11-19')]).toEqual(['crm-control']);
    expect([...newItemKeys(list, 'admin', new Set(['d:crm-control']), '2026-11-19')]).toEqual([]);
  });
});
