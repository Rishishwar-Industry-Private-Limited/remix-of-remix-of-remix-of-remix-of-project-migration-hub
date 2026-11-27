import { describe, expect, it } from 'vitest';
import { canSendCode, checkCode, mustVerify, type VerifyRow } from './verify';

const base: VerifyRow = { phone: '919876543210', verified_at: null, code_hash: 'h1', code_expires_at: '2026-11-23T10:10:00Z', tries: 0, sends_today: 1, last_sent_at: '2026-11-23T10:00:00Z', sends_day: '2026-11-23' };
const at = (iso: string) => Date.parse(iso);

describe('staff WhatsApp number check', () => {
  it('every staff user must verify, except Admin', () => {
    expect(mustVerify({ isAdmin: false, senderReady: true, setupReady: true, row: null })).toBe(true);
    expect(mustVerify({ isAdmin: true, senderReady: true, setupReady: true, row: null })).toBe(false);
    expect(mustVerify({ isAdmin: false, senderReady: true, setupReady: true, row: { verified_at: '2026-11-23T10:05:00Z' } })).toBe(false);
  });
  it('nobody is locked out while WhatsApp is not connected', () => {
    expect(mustVerify({ isAdmin: false, senderReady: false, setupReady: true, row: null })).toBe(false);
    expect(mustVerify({ isAdmin: false, senderReady: true, setupReady: false, row: null })).toBe(false);
  });
  it('a new code waits 60 seconds and stops after 5 a day', () => {
    expect(canSendCode(base, '2026-11-23', at('2026-11-23T10:00:30Z')).ok).toBe(false);
    expect(canSendCode(base, '2026-11-23', at('2026-11-23T10:01:01Z')).ok).toBe(true);
    expect(canSendCode({ ...base, sends_today: 5 }, '2026-11-23', at('2026-11-23T11:00:00Z')).ok).toBe(false);
    expect(canSendCode({ ...base, sends_today: 5 }, '2026-11-24', at('2026-11-24T09:00:00Z')).ok).toBe(true);
  });
  it('the code works for 10 minutes and locks after 5 wrong tries', () => {
    expect(checkCode(base, 'h1', at('2026-11-23T10:09:00Z'))).toBe('ok');
    expect(checkCode(base, 'h2', at('2026-11-23T10:09:00Z'))).toBe('wrong');
    expect(checkCode(base, 'h1', at('2026-11-23T10:11:00Z'))).toBe('expired');
    expect(checkCode({ ...base, tries: 5 }, 'h1', at('2026-11-23T10:01:00Z'))).toBe('locked');
  });
});
