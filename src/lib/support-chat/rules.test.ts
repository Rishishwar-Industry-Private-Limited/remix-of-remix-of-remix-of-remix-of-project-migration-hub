import { describe, expect, it } from 'vitest';
import { cleanMessage, filterInbox, isUnread, presenceLabel, presenceOf, tickFor } from './rules';

const now = Date.parse('2026-11-24T10:00:00Z');
const at = (secondsAgo: number) => new Date(now - secondsAgo * 1000).toISOString();

describe('support chat presence', () => {
  it('shows typing only while online and before the typing deadline', () => {
    expect(presenceOf(at(5), at(-3), true, now)).toBe('typing');
    expect(presenceOf(at(5), at(2), true, now)).toBe('in_chat');
  });
  it('online within 45 seconds, away up to 5 minutes, then offline', () => {
    expect(presenceOf(at(40), null, false, now)).toBe('online');
    expect(presenceOf(at(46), null, true, now)).toBe('away');
    expect(presenceOf(at(301), null, false, now)).toBe('offline');
    expect(presenceOf(null, null, false, now)).toBe('never');
  });
  it('labels last seen time', () => {
    expect(presenceLabel('away', at(180), now)).toBe('Away · last seen 3 min ago');
    expect(presenceLabel('offline', at(7200), now)).toBe('Offline · last seen 2 h ago');
  });
});

describe('support chat messages', () => {
  it('rejects empty and over-long messages', () => {
    expect(cleanMessage('   \n ')).toEqual({ ok: false, error: 'Write a message first.' });
    expect(cleanMessage('x'.repeat(2001)).ok).toBe(false);
    expect(cleanMessage(' hi\n\n\n\nthere ')).toEqual({ ok: true, body: 'hi\n\nthere' });
  });
  it('unread only when the other side wrote after this side last read', () => {
    const chat = { last_message_at: at(10), last_sender: 'staff', customer_read_at: at(60), staff_read_at: at(5) };
    expect(isUnread(chat, 'customer')).toBe(true);
    expect(isUnread(chat, 'staff')).toBe(false);
    expect(isUnread({ ...chat, customer_read_at: at(1) }, 'customer')).toBe(false);
  });
  it('two ticks once the other side opened the chat after the message', () => {
    expect(tickFor(at(30), at(10))).toBe('seen');
    expect(tickFor(at(30), at(40))).toBe('sent');
    expect(tickFor(at(30), null)).toBe('sent');
  });
});

describe('support chat inbox', () => {
  const base = { customer_read_at: null, staff_read_at: null, last_sender: 'customer', customer_email: '', last_message_preview: '' };
  const chats = [
    { ...base, id: 'a', status: 'open', assigned_to: 'me', customer_name: 'Asha', last_message_at: at(5) },
    { ...base, id: 'b', status: 'waiting', assigned_to: null, customer_name: 'Ravi', last_message_at: at(50) },
    { ...base, id: 'c', status: 'resolved', assigned_to: 'me', customer_name: 'Meena', last_message_at: at(1) },
    { ...base, id: 'd', status: 'open', assigned_to: 'other', customer_name: 'Kiran', last_message_at: at(2) },
  ];
  it('puts waiting chats first and hides resolved from open chats', () => {
    expect(filterInbox(chats, 'open', 'me', '').map(c => c.id)).toEqual(['b', 'd', 'a']);
  });
  it('mine = assigned to me and not resolved; search by name', () => {
    expect(filterInbox(chats, 'mine', 'me', '').map(c => c.id)).toEqual(['a']);
    expect(filterInbox(chats, 'resolved', 'me', 'mee').map(c => c.id)).toEqual(['c']);
  });
});
