import { z } from 'zod';

export const mentorProfileSchema = z.object({
  name: z.string().trim().min(2).max(100), headline: z.string().trim().min(3).max(150),
  location: z.string().trim().max(100), bio: z.string().trim().min(20).max(4000),
  expertise: z.array(z.string().trim().min(1).max(60)).min(1).max(15),
  experience: z.string().trim().max(2000), qualifications: z.string().trim().max(1500),
  languages: z.string().trim().max(200), availability: z.string().trim().max(300),
  fee: z.number().min(0).max(1000000), feeUnit: z.enum(['session', 'hour', 'month']),
  sessionMinutes: z.number().int().min(15).max(480), published: z.boolean(),
});
export type MentorValues = z.infer<typeof mentorProfileSchema>;
export const emptyMentor: MentorValues = { name: '', headline: '', location: '', bio: '', expertise: [], experience: '', qualifications: '', languages: '', availability: '', fee: 0, feeUnit: 'session', sessionMinutes: 60, published: false };
export const mentorRequestSchema = z.object({ startupId: z.string().uuid(), subject: z.string().trim().min(5).max(150), message: z.string().trim().min(15).max(2000) });
export const pitchDeckSchema = z.object({
  name: z.string().trim().min(2).max(150), problem: z.string().trim().min(10).max(2000),
  solution: z.string().trim().min(10).max(2000), market: z.string().trim().min(10).max(2000),
  businessModel: z.string().trim().min(10).max(2000), traction: z.string().trim().max(2000),
  team: z.string().trim().min(5).max(2000), ask: z.string().trim().min(5).max(2000),
});
export type PitchValues = z.infer<typeof pitchDeckSchema>;
export function mentorFeeLabel(fee: number, unit: MentorValues['feeUnit']) {
  return fee === 0 ? 'Free' : `${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(fee)} / ${unit}`;
}