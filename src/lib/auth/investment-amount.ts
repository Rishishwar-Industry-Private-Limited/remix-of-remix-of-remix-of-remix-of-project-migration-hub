import { z } from 'zod';
import type { SignupType } from './signup-types';

/** Planned investment only; it neither takes payment nor grants portal access. */
export function parseInvestmentAmount(type: SignupType, value: unknown): number | null {
  if (type !== 'investor') return null;
  const text = String(value ?? '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) throw new Error('Enter how much you want to invest in INR.');
  const result = z.number().finite().positive().max(Number.MAX_SAFE_INTEGER).safeParse(Number(text));
  if (!result.success) throw new Error('Enter a valid investment amount greater than zero.');
  return result.data;
}

export function formatInvestmentAmount(value: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(value);
}