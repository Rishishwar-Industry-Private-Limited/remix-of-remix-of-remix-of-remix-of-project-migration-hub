/** Two-way Support chat: presence, unread and tick rules shared by the person's chat window and the Support inbox. */

/** A heartbeat younger than this means the person is online (the app pings every 15 s). */
export const ONLINE_MS = 45_000;
/** Seen within this window but not now → "Away"; older → "Offline". */
export const AWAY_MS = 5 * 60_000;
export const PING_MS = 15_000;
export const MAX_MESSAGE = 2000;

export type Presence = 'typing' | 'in_chat' | 'online' | 'away' | 'offline' | 'never';
export type Side = 'customer' | 'staff';
export type ChatStatus = 'waiting' | 'open' | 'resolved';

type Stamp = string | null | undefined;
const ms = (s: Stamp) => (s ? new Date(s).getTime() : NaN);

/** Live status of one side of a chat from its last heartbeat, typing deadline and whether the chat window is open. */
export function presenceOf(seenAt: Stamp, typingUntil: Stamp, viewing: boolean, now: number): Presence {
  const seen = ms(seenAt);
  if (Number.isNaN(seen)) return 'never';
  const age = now - seen;
  if (age <= ONLINE_MS) {
    if (ms(typingUntil) > now) return 'typing';
    return viewing ? 'in_chat' : 'online';
  }
  return age <= AWAY_MS ? 'away' : 'offline';
}

/** "3 min ago" style text for last seen. */
export function ago(at: Stamp, now: number): string {
  const t = ms(at); if (Number.isNaN(t)) return '';
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60); if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24); return `${d} day${d === 1 ? '' : 's'} ago`;
}

export function presenceLabel(p: Presence, seenAt: Stamp, now: number): string {
  switch (p) {
    case 'typing': return 'Typing…';
    case 'in_chat': return 'In the chat now';
    case 'online': return 'Online';
    case 'away': return `Away · last seen ${ago(seenAt, now)}`;
    case 'offline': return `Offline · last seen ${ago(seenAt, now)}`;
    default: return 'Not seen yet';
  }
}

export const presenceTone = (p: Presence): 'success' | 'warning' | 'muted' => p === 'typing' || p === 'in_chat' || p === 'online' ? 'success' : p === 'away' ? 'warning' : 'muted';

/** Trimmed message ready to send, or an error to show. */
export function cleanMessage(raw: string): { ok: true; body: string } | { ok: false; error: string } {
  const body = raw.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!body) return { ok: false, error: 'Write a message first.' };
  if (body.length > MAX_MESSAGE) return { ok: false, error: `Message is too long (${MAX_MESSAGE} characters at most).` };
  return { ok: true, body };
}

type ChatLike = { last_message_at: string; last_sender: string; customer_read_at: string | null; staff_read_at: string | null };
/** True when the other side wrote something this side has not opened yet. */
export function isUnread(chat: ChatLike, side: Side): boolean {
  if (chat.last_sender !== (side === 'customer' ? 'staff' : 'customer')) return false;
  const read = ms(side === 'customer' ? chat.customer_read_at : chat.staff_read_at);
  return Number.isNaN(read) || ms(chat.last_message_at) > read;
}

/** One tick = sent, two ticks = the other side has opened the chat since the message was sent. */
export function tickFor(messageAt: string, otherReadAt: Stamp): 'sent' | 'seen' {
  const read = ms(otherReadAt);
  return !Number.isNaN(read) && read >= ms(messageAt) ? 'seen' : 'sent';
}

export const chatStatusLabel: Record<ChatStatus, string> = { waiting: 'Waiting for Support', open: 'Open', resolved: 'Resolved' };

export type InboxFilter = 'waiting' | 'mine' | 'open' | 'resolved';
type InboxChat = ChatLike & { status: string; assigned_to: string | null; customer_name: string; customer_email: string; last_message_preview: string };
/** Support inbox tabs and search; waiting chats first, then newest message first. */
export function filterInbox<T extends InboxChat>(chats: T[], filter: InboxFilter, me: string, search: string): T[] {
  const needle = search.trim().toLowerCase();
  const pick = (c: T) => filter === 'waiting' ? c.status === 'waiting' : filter === 'mine' ? c.assigned_to === me && c.status !== 'resolved' : filter === 'open' ? c.status !== 'resolved' : c.status === 'resolved';
  return chats.filter(c => pick(c) && (!needle || `${c.customer_name} ${c.customer_email} ${c.last_message_preview}`.toLowerCase().includes(needle)))
    .sort((a, b) => (a.status === 'waiting' ? 0 : 1) - (b.status === 'waiting' ? 0 : 1) || b.last_message_at.localeCompare(a.last_message_at));
}
