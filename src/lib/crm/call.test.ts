import { describe, expect, it } from 'vitest';
import { callOutcomeBody, callStartedBody, telHref } from './call';

describe('one-tap call', () => {
  it('adds +91 to a 10-digit Indian mobile', () => {
    expect(telHref('98765 43210')).toBe('tel:+919876543210');
  });
  it('keeps a number that already has a country code', () => {
    expect(telHref('+91-98765-43210')).toBe('tel:+919876543210');
    expect(telHref('919876543210')).toBe('tel:+919876543210');
  });
  it('drops the leading 0 of an 11-digit number', () => {
    expect(telHref('09876543210')).toBe('tel:+919876543210');
  });
  it('gives no Call button for a missing or short number', () => {
    expect(telHref('')).toBeNull();
    expect(telHref('12345')).toBeNull();
    expect(telHref(null)).toBeNull();
  });
  it('logs the call with the customer name and Indian time', () => {
    expect(callStartedBody('Asha Verma', new Date('2026-11-24T04:30:00Z'))).toBe('Called Asha Verma from the CRM at 10:00 am.');
  });
  it('saves the result and the note together', () => {
    expect(callOutcomeBody('call_back', 'Evening after 6')).toBe('Call result: Asked to call back later\nEvening after 6');
    expect(callOutcomeBody('no_answer', '  ')).toBe('Call result: No answer');
  });
});
