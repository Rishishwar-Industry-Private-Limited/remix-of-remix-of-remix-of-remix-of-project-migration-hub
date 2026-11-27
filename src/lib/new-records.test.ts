import { describe, expect, it } from 'vitest';
import { NEW_RECORD_HOURS, countNewRecords, emptyNewRecordState, isNewRecord, openRecord, parseNewRecordState, pruneNewRecordState, seeAllRecords } from './new-records';

const now = Date.parse('2026-11-19T10:00:00Z');
const hoursAgo = (h: number) => new Date(now - h * 3_600_000).toISOString();

describe('new record tags', () => {
  it('a record that arrived 1 hour ago and was never opened is New', () => {
    expect(isNewRecord('a', hoursAgo(1), emptyNewRecordState(), now)).toBe(true);
  });
  it('stays New for 72 hours, then the tag goes', () => {
    expect(NEW_RECORD_HOURS).toBe(72);
    expect(isNewRecord('a', hoursAgo(71.9), emptyNewRecordState(), now)).toBe(true);
    expect(isNewRecord('a', hoursAgo(72), emptyNewRecordState(), now)).toBe(false);
  });
  it('opening a record removes only its own tag', () => {
    const s = openRecord(emptyNewRecordState(), 'a', now);
    expect(isNewRecord('a', hoursAgo(1), s, now)).toBe(false);
    expect(isNewRecord('b', hoursAgo(1), s, now)).toBe(true);
  });
  it('mark all as seen clears current records but a record arriving later is New again', () => {
    const s = seeAllRecords(emptyNewRecordState(), now);
    expect(isNewRecord('a', hoursAgo(1), s, now)).toBe(false);
    expect(isNewRecord('b', new Date(now + 60_000).toISOString(), s, now + 120_000)).toBe(true);
  });
  it('a record with no or bad date is never New', () => {
    expect(isNewRecord('a', null, emptyNewRecordState(), now)).toBe(false);
    expect(isNewRecord('a', 'not a date', emptyNewRecordState(), now)).toBe(false);
  });
  it('counts only the New rows', () => {
    const s = openRecord(emptyNewRecordState(), 'b', now);
    expect(countNewRecords([{ id: 'a', createdAt: hoursAgo(2) }, { id: 'b', createdAt: hoursAgo(2) }, { id: 'c', createdAt: hoursAgo(100) }], s, now)).toBe(1);
  });
  it('forgets opens older than the window and survives bad stored data', () => {
    const s = { opened: { old: now - 80 * 3_600_000, fresh: now - 3_600_000 }, seenAllAt: 5 };
    expect(Object.keys(pruneNewRecordState(s, now).opened)).toEqual(['fresh']);
    expect(parseNewRecordState('{broken')).toEqual(emptyNewRecordState());
    expect(parseNewRecordState(JSON.stringify(s))).toEqual(s);
  });
});
