import { describe, expect, it } from 'vitest';
import { matchZohoPayment, parseZohoPayment, paymentCheckLabel, sameKey, statusAfterZohoCheck, ZOHO_AUTO_PROVIDER } from './zoho-billing';

describe('Zoho Billing payment notifications', () => {
  it('reads payment ID, UTR, amount and payer from a nested webhook body', () => {
    const p = parseZohoPayment({ event_type: 'payment_thankyou', data: { payment: { payment_id: '2950000000123', amount: '1,180.00', reference_number: 'pay_ABC123', email: 'Asha@Example.com', mobile: '+91 98765 43210', customer_name: 'Asha', autotransaction: { bank_reference_number: '412356789012' } } } });
    expect(p).toMatchObject({ paymentId: '2950000000123', reference: 'pay_ABC123', utr: '412356789012', amountPaise: 118000, email: 'asha@example.com', phone: '9876543210' });
  });
  it('ignores bodies without a payment ID or amount', () => {
    expect(parseZohoPayment({ data: { amount: 100 } })).toBeNull();
    expect(parseZohoPayment({ payment: { payment_id: 'P12345', amount: 0 } })).toBeNull();
  });
  const now = Date.parse('2026-11-23T12:00:00Z');
  const rows = [
    { payment_id: 'A', utr: 'U1', amount_paise: 118000, email: 'asha@example.com', phone: '9876543210', received_at: '2026-11-23T11:00:00Z', claimed: false },
    { payment_id: 'B', utr: 'U2', amount_paise: 118000, email: 'asha@example.com', phone: '', received_at: '2026-11-23T04:00:00Z', claimed: false },
    { payment_id: 'C', utr: '', amount_paise: 118000, email: 'other@example.com', phone: '9876543210', received_at: '2026-11-23T11:30:00Z', claimed: true },
  ];
  it('matches by email or mobile, same amount, within 6 hours, unclaimed only', () => {
    expect(matchZohoPayment(rows, { email: 'ASHA@example.com', phone: '', amountPaise: 118000 }, now)?.payment_id).toBe('A');
    expect(matchZohoPayment(rows, { email: '', phone: '+91 98765-43210', amountPaise: 118000 }, now)?.payment_id).toBe('A');
    expect(matchZohoPayment(rows, { email: 'asha@example.com', phone: '', amountPaise: 50000 }, now)).toBeNull();
    expect(matchZohoPayment(rows.slice(1), { email: 'asha@example.com', phone: '', amountPaise: 118000 }, now)).toBeNull();
  });
  it('compares webhook keys exactly', () => {
    expect(sameKey('abc123', 'abc123')).toBe(true);
    expect(sameKey('abc123', 'abc124')).toBe(false);
    expect(sameKey('', '')).toBe(false);
  });
});

describe('Auto + manual payment checking', () => {
  it('verifies a payment found in Zoho automatically', () => {
    expect(statusAfterZohoCheck(true)).toBe('paid');
  });
  it('sends a payment not found in Zoho to the manual check', () => {
    expect(statusAfterZohoCheck(false)).toBe('reference_submitted');
  });
  it('labels who confirmed the payment', () => {
    expect(paymentCheckLabel(ZOHO_AUTO_PROVIDER, 'paid')).toBe('Auto · Zoho');
    expect(paymentCheckLabel('manual', 'paid')).toBe('Manual check');
    expect(paymentCheckLabel('manual', 'reference_submitted')).toBe('Waiting for manual check');
  });
});
