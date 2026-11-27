import { describe, expect, it } from 'vitest';
import { namedLinkNameProblem, namedLinkTotals, namedLinkUrls } from './referral-named';

describe('named referral links', () => {
  it('gives one link for the chosen form', () => {
    expect(namedLinkUrls('https://riloyd.in', 'BDE001-K7M2Q', 'education')).toEqual([{ key: 'education', label: 'Student Scholarship & Sponsorship', url: 'https://riloyd.in/education-support?ref=BDE001-K7M2Q' }]);
  });
  it('gives a link for every form when no form is chosen', () => {
    expect(namedLinkUrls('https://riloyd.in', 'BDE001-K7M2Q', null).length).toBeGreaterThan(5);
  });
  it('adds up forms, pending and won across links', () => {
    const t = namedLinkTotals([{ forms_total: 5, completed: 3, in_progress: 2, payment_pending: 1, paid: 2, leads_open: 3, leads_won: 1 }, { forms_total: '2', completed: '2' }]);
    expect(t.forms_total).toBe(7); expect(t.completed).toBe(5); expect(t.in_progress).toBe(2); expect(t.leads_won).toBe(1);
  });
  it('needs a name', () => {
    expect(namedLinkNameProblem(' ')).not.toBeNull();
    expect(namedLinkNameProblem('ABC College, Jaipur')).toBeNull();
  });
});
