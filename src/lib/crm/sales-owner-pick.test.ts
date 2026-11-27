import { describe, expect, it } from 'vitest';
import { assignmentMethod, candidateLabel, resolveRecommendation, type SalesCandidate } from './sales-owner-pick';

const people: SalesCandidate[] = [
  { userId: '11111111-1111-4111-8111-111111111111', name: 'Asha', role: 'BDE', openLeads: 3, wonLeads: 1, rotationCount: 2, wonServices: [] },
  { userId: '22222222-2222-4222-8222-222222222222', name: 'Ravi', role: 'BDM', openLeads: 1, wonLeads: 4, rotationCount: 2, wonServices: ['Business Funding'] },
];

describe('AI sales owner suggestion', () => {
  it('labels candidates S1, S2 and maps the answer back to that person', () => {
    expect(candidateLabel(1)).toBe('S2');
    expect(resolveRecommendation('S2', people)?.name).toBe('Ravi');
  });
  it('ignores answers that are not one of the listed people', () => {
    expect(resolveRecommendation('S3', people)).toBeNull();
    expect(resolveRecommendation('Ravi', people)).toBeNull();
  });
});

describe('Sales assignment method for analytics', () => {
  it('a referral owner keeps the lead whatever Support picked', () => {
    expect(assignmentMethod('existing_owner', people[0]!.userId, people[0]!.userId)).toBe('existing_owner');
  });
  it('no pick means automatic equal sharing', () => {
    expect(assignmentMethod('rotation', '', people[1]!.userId)).toBe('rotation');
  });
  it('picking the AI suggestion is counted separately from a manual pick', () => {
    expect(assignmentMethod('chosen', people[1]!.userId, people[1]!.userId)).toBe('ai_suggested');
    expect(assignmentMethod('chosen', people[0]!.userId, people[1]!.userId)).toBe('manual');
  });
});
