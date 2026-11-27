import { z } from 'zod';

export const CONTACT_CONSENT_VERSION = 'contact-referral-v1';
export function normaliseContactPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!raw.trim().startsWith('+') && digits.length === 10) return `+91${digits}`;
  return `+${digits}`;
}
export const referralContactSchema = z.object({
  name: z.string().trim().max(100).default(''),
  phone: z.string().transform(normaliseContactPhone).pipe(z.string().regex(/^\+[1-9]\d{7,14}$/, 'सही नंबर और देश कोड लिखें।')),
});
export type ReferralContact = z.infer<typeof referralContactSchema>;
export const contactReferralInputSchema = z.object({
  contacts: z.array(referralContactSchema).min(1).max(50),
  batchId: z.string().uuid(),
  referralCode: z.string().trim().regex(/^[A-Z0-9-]{0,40}$/).default(''),
  referralPath: z.string().max(200).regex(/^\/[A-Za-z0-9/_-]*$/).refine(p => !['/contact','/contact/'].includes(p)).default('/'),
  sharingConsent: z.literal(true, { error: 'संपर्क साझा करने की अनुमति आवश्यक है।' }),
  recipientPermission: z.literal(true, { error: 'संपर्क के व्यक्ति की अनुमति आवश्यक है।' }),
});
export const referralReviewSchema = z.object({ id: z.string().uuid(), status: z.enum(['new','reviewed','contacted','closed']), note: z.string().trim().max(1000) });
export function uniqueReferralContacts(contacts: ReferralContact[]): ReferralContact[] {
  return [...new Map(contacts.map(c => [normaliseContactPhone(c.phone), { name: c.name, phone: normaliseContactPhone(c.phone) }])).values()];
}

type PickedContact = { name?: string[]; tel?: string[] };
export function pickerContacts(contacts: PickedContact[]): ReferralContact[] {
  return uniqueReferralContacts(contacts.flatMap(c => (c.tel ?? []).flatMap(phone => {
    const result = referralContactSchema.safeParse({ name: c.name?.[0] ?? '', phone });
    return result.success ? [result.data] : [];
  }))).slice(0, 50);
}
export function marketingContactAccess(isMarketingStaff: boolean | null, checkFailed: boolean): boolean {
  return isMarketingStaff === true && !checkFailed;
}