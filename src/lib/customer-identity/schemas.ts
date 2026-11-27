import { z } from 'zod';

export const customerIdentityFields = z.object({
  forSomeoneElse: z.preprocess(value => value === true || value === 'on' || value === 'true', z.boolean()).default(false),
  aadhaarNumber: z.preprocess(value => value ?? '', z.string().trim().max(12).refine(value => value === '' || /^[2-9]\d{11}$/.test(value), 'Enter the new applicant\'s valid 12-digit Aadhaar number.')),
});

export type CustomerIdentityInput = {
  fullName: string;
  email: string;
  mobile: string;
  forSomeoneElse?: boolean | undefined;
  aadhaarNumber?: string | undefined;
  city?: string | undefined;
  organization?: string | undefined;
};

export const customerAutofillSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(255),
  mobile: z.string().trim().min(8).max(20),
});

export type CustomerAutofill = { fullName?: string; city?: string; organization?: string };
