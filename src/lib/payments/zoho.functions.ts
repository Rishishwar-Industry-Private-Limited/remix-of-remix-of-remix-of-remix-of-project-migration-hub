import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';

/** Public: after paying on the Zoho page, the form asks whether Zoho has reported this payer's payment yet. */
export const findZohoPayment = createServerFn({ method: 'POST' })
  .inputValidator((v: unknown) => z.object({ email: z.string().trim().toLowerCase().max(254).email().or(z.literal('')), phone: z.string().trim().max(20), amountPaise: z.number().int().positive().max(1e9) }).parse(v))
  .handler(async ({ data }) => {
    const { zohoConfigured, lookupZohoPayment } = await import('./zoho.server');
    if (!zohoConfigured()) return { configured: false as const, payment: null };
    if (!data.email && data.phone.replace(/\D/g, '').length < 10) return { configured: true as const, payment: null };
    return { configured: true as const, payment: await lookupZohoPayment(data) };
  });
