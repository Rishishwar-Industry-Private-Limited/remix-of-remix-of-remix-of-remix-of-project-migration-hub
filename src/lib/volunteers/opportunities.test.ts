import { describe, expect, it } from 'vitest';
import { isOpenOn, matcherInputSchema, modeFits, opportunityDraftProblem, opportunityLabel, parseSkills, resolvePicks, sharedDays } from './opportunities';

describe('volunteer opportunities', () => {
  it('closed or finished opportunities are never offered', () => {
    expect(isOpenOn({ status: 'closed', ends_on: null }, '2026-11-22')).toBe(false);
    expect(isOpenOn({ status: 'open', ends_on: '2026-11-21' }, '2026-11-22')).toBe(false);
    expect(isOpenOn({ status: 'open', ends_on: '2026-11-22' }, '2026-11-22')).toBe(true);
    expect(isOpenOn({ status: 'open', ends_on: null }, '2026-11-22')).toBe(true);
  });

  it('only labels from the list are accepted, without repeats, at most three', () => {
    const list = ['a', 'b', 'c', 'd'];
    const picks = resolvePicks([{ opportunity: 'O2', reason: 'x' }, { opportunity: 'O9', reason: 'y' }, { opportunity: 'O2', reason: 'z' }, { opportunity: 'O1', reason: '' }, { opportunity: 'O3', reason: '' }, { opportunity: 'O4', reason: '' }], list);
    expect(picks.map(p => p.item)).toEqual(['b', 'a', 'c']);
    expect(resolvePicks([{ opportunity: 'Teach maths', reason: '' }], list)).toEqual([]);
    expect(opportunityLabel(0)).toBe('O1');
  });

  it('days: fixed days must overlap, no fixed days fits any day', () => {
    expect(sharedDays(['sat', 'sun'], ['fri', 'sat'])).toEqual(['sat']);
    expect(sharedDays([], ['mon'])).toEqual(['mon']);
  });

  it('online-only volunteers do not fit in-person-only work', () => {
    expect(modeFits('in_person', 'online')).toBe(false);
    expect(modeFits('either', 'online')).toBe(true);
    expect(modeFits('online', 'either')).toBe(true);
  });

  it('volunteer must describe skills in at least 10 characters', () => {
    expect(matcherInputSchema.safeParse({ skills: 'talking' }).success).toBe(false);
    expect(matcherInputSchema.safeParse({ skills: 'Good at speaking Hindi' }).success).toBe(true);
  });

  it('admin draft rules: title, date order and volunteers needed', () => {
    expect(opportunityDraftProblem({ title: 'ab', starts_on: '', ends_on: '', slots: '' })).not.toBeNull();
    expect(opportunityDraftProblem({ title: 'School talk', starts_on: '2026-12-05', ends_on: '2026-12-01', slots: '' })).not.toBeNull();
    expect(opportunityDraftProblem({ title: 'School talk', starts_on: '', ends_on: '', slots: '0' })).not.toBeNull();
    expect(opportunityDraftProblem({ title: 'School talk', starts_on: '2026-12-01', ends_on: '2026-12-05', slots: '4' })).toBeNull();
  });

  it('skills list is trimmed and de-duplicated', () => {
    expect(parseSkills('Hindi, public speaking ,, Hindi')).toEqual(['Hindi', 'public speaking']);
  });
});
