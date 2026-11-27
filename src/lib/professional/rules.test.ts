import { describe, expect, it } from 'vitest';
import { emptyMentor, mentorFeeLabel, mentorProfileSchema, pitchDeckSchema } from './rules';
describe('professional profiles', () => {
  it('shows mentor charges per session', () => expect(mentorFeeLabel(1500, 'session')).toBe('₹1,500 / session'));
  it('accepts free mentoring but never a negative fee', () => {
    const value = { ...emptyMentor, name: 'Asha Singh', headline: 'Startup strategy mentor', bio: 'Experienced founder helping early stage startups.', expertise: ['Strategy'] };
    expect(mentorProfileSchema.safeParse(value).success).toBe(true);
    expect(mentorProfileSchema.safeParse({ ...value, fee: -1 }).success).toBe(false);
  });
  it('requires the startup problem and solution in a generated pitch deck', () => {
    const value = { name: 'Green Tech', problem: 'Farmers need accessible tools.', solution: 'Affordable farming sensors.', market: 'Indian smallholder farmers.', businessModel: 'Monthly subscriptions.', traction: '', team: 'Two founders', ask: 'Seed capital' };
    expect(pitchDeckSchema.safeParse(value).success).toBe(true);
    expect(pitchDeckSchema.safeParse({ ...value, solution: '' }).success).toBe(false);
  });
});