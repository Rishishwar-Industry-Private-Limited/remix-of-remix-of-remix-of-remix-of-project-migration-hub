import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, MessagesSquare, RotateCcw, UserPlus } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Empty, ErrorNote, inputCls, Loading, Pill } from '@/components/work/common';
import { ago, chatStatusLabel, filterInbox, isUnread, presenceLabel, presenceOf, type ChatStatus, type InboxFilter } from '@/lib/support-chat/rules';
import { sendChat, updateChat, useChatMessages, useClock, useHeartbeat, useInboxChats, type Chat } from './data';
import { Composer, MessageList, PresenceDot } from './messages';

const tabs: [InboxFilter, string][] = [['waiting', 'Waiting'], ['mine', 'My chats'], ['open', 'All open'], ['resolved', 'Resolved']];
const statusTone = (s: string) => s === 'waiting' ? 'warning' as const : s === 'open' ? 'success' as const : 'muted' as const;

/** Support desk → Live chat: every chat from every dashboard, the person's live status, reply, take, hand over and resolve. */
export function LiveChat({ uid }: { uid: string }) {
  const now = useClock();
  const [filter, setFilter] = useState<InboxFilter>('waiting');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const inbox = useInboxChats(true);
  const chats = inbox.data ?? [];
  const chat = chats.find(c => c.id === selected) ?? null;
  // While the inbox is open this person shows as online on their chats; the open chat is also marked seen.
  const typing = useHeartbeat(chat?.id ?? null, !!chat, true, true);
  const list = filterInbox(chats, filter, uid, search);
  const count = (f: InboxFilter) => filterInbox(chats, f, uid, '').length;

  return <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
    <section aria-label="Chats" className={`dash-card flex min-h-[420px] flex-col overflow-hidden p-0 lg:h-[calc(100dvh-12rem)] ${chat ? 'hidden lg:flex' : 'flex'}`}>
      <div className="border-b border-border p-3">
        <div role="tablist" aria-label="Chat filter" className="mb-2 grid grid-cols-4 gap-1 rounded-lg bg-muted p-1">
          {tabs.map(([k, name]) => <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}
            className={`rounded-md px-1.5 py-1.5 text-[11px] font-semibold sm:text-xs ${filter === k ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'}`}>{name}{k !== 'resolved' && <span className="ml-1 tabular-nums">{count(k)}</span>}</button>)}
        </div>
        <input type="search" className={inputCls} placeholder="Search name, email or message" aria-label="Search chats" value={search} onChange={e => setSearch(e.target.value)} />
      </div>
      <ErrorNote error={inbox.error} />
      {inbox.isPending ? <div className="px-4"><Loading /></div> : !list.length ? <Empty>No chats here.</Empty> :
        <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">{list.map(c => <ChatRow key={c.id} chat={c} now={now} active={c.id === selected} onOpen={() => setSelected(c.id)} />)}</ul>}
    </section>
    {chat ? <Conversation key={chat.id} chat={chat} uid={uid} now={now} onTyping={typing} onBack={() => setSelected(null)} />
      : <section className="dash-card hidden min-h-[420px] flex-col items-center justify-center gap-2 text-center lg:flex lg:h-[calc(100dvh-12rem)]"><MessagesSquare className="size-10 text-primary" aria-hidden="true" /><p className="font-semibold">Choose a chat</p><p className="max-w-xs text-sm text-muted-foreground">People write here from any dashboard. Waiting chats are shown first — reply to take one.</p></section>}
  </div>;
}

function ChatRow({ chat: c, now, active, onOpen }: { chat: Chat; now: number; active: boolean; onOpen: () => void }) {
  const p = presenceOf(c.customer_seen_at, c.customer_typing_until, c.customer_viewing, now);
  const unread = isUnread(c, 'staff');
  return <li><button type="button" onClick={onOpen} aria-current={active ? 'true' : undefined} className={`flex w-full gap-3 px-3 py-3 text-left hover:bg-muted/60 ${active ? 'bg-accent' : ''}`}>
    <span className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">{(c.customer_name || '?').slice(0, 1).toUpperCase()}<PresenceDot presence={p} className="absolute bottom-0 right-0 ring-2 ring-card" /></span>
    <span className="min-w-0 flex-1">
      <span className="flex items-center gap-2"><span className={`truncate text-sm ${unread ? 'font-bold' : 'font-semibold'}`}>{c.customer_name || 'Customer'}</span><span className="ml-auto shrink-0 text-[11px] text-muted-foreground">{ago(c.last_message_at, now)}</span></span>
      <span className="block truncate text-xs text-muted-foreground">{p === 'typing' ? 'Typing…' : `${c.last_sender === 'staff' ? 'You: ' : ''}${c.last_message_preview}`}</span>
      <span className="mt-1 flex flex-wrap items-center gap-1.5"><Pill tone={statusTone(c.status)}>{chatStatusLabel[c.status as ChatStatus] ?? c.status}</Pill>{c.assigned_name && <span className="truncate text-[11px] text-muted-foreground">{c.assigned_name}</span>}{unread && <span className="ml-auto size-2.5 rounded-full bg-primary" aria-label="Unread" />}</span>
    </span>
  </button></li>;
}

function Conversation({ chat: c, uid, now, onTyping, onBack }: { chat: Chat; uid: string; now: number; onTyping: () => void; onBack: () => void }) {
  const qc = useQueryClient();
  const messages = useChatMessages(c.id, true);
  const [error, setError] = useState<unknown>(null); const [busy, setBusy] = useState(false); const [to, setTo] = useState('');
  const team = useQuery({ queryKey: ['support-team-chat', uid], queryFn: async () => { const { data, error } = await supabase.rpc('support_team'); if (error) throw error; return data.filter(m => m.active && m.user_id !== uid); } });
  const refresh = async () => { await Promise.all([qc.invalidateQueries({ queryKey: ['support-chat-inbox'] }), qc.invalidateQueries({ queryKey: ['support-chat-messages', c.id] })]); };
  const act = async (action: 'take' | 'transfer' | 'resolve' | 'reopen', target?: string) => { setBusy(true); setError(null); try { await updateChat(c.id, action, target); setTo(''); await refresh(); } catch (e) { setError(e); } finally { setBusy(false); } };
  const p = presenceOf(c.customer_seen_at, c.customer_typing_until, c.customer_viewing, now);
  const resolved = c.status === 'resolved';

  return <section aria-label={`Chat with ${c.customer_name}`} className="dash-card flex h-[calc(100dvh-13.5rem)] min-h-[420px] flex-col overflow-hidden p-0 lg:h-[calc(100dvh-12rem)]">
    <header className="border-b border-border px-3 py-3 sm:px-4">
      <div className="flex items-start gap-2">
        <Button size="icon" variant="ghost" className="-ml-1 shrink-0 lg:hidden" onClick={onBack} aria-label="Back to chats"><ArrowLeft className="size-4" /></Button>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">{c.customer_name || 'Customer'}<Pill tone={statusTone(c.status)}>{chatStatusLabel[c.status as ChatStatus] ?? c.status}</Pill></p>
          <p className="flex items-center gap-1.5 text-xs font-medium" aria-live="polite"><PresenceDot presence={p} /><span className={p === 'typing' || p === 'in_chat' || p === 'online' ? 'text-[var(--dash-success)]' : 'text-muted-foreground'}>{presenceLabel(p, c.customer_seen_at, now)}</span></p>
          <p className="truncate text-[11px] text-muted-foreground">{[c.customer_email, c.started_from && `from ${c.started_from}`, c.assigned_name ? `with ${c.assigned_name}` : 'not taken yet'].filter(Boolean).join(' · ')}</p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {!resolved && c.assigned_to !== uid && <Button size="sm" disabled={busy} onClick={() => void act('take')}><UserPlus className="size-4" />Take chat</Button>}
        {!resolved && <Button size="sm" variant="outline" disabled={busy} onClick={() => void act('resolve')}><CheckCircle2 className="size-4" />Resolve</Button>}
        {resolved && <Button size="sm" variant="outline" disabled={busy} onClick={() => void act('reopen')}><RotateCcw className="size-4" />Reopen</Button>}
        {!resolved && !!team.data?.length && <span className="flex items-center gap-1.5">
          <select aria-label="Hand chat to" className={`${inputCls} h-8 w-auto max-w-[11rem] text-xs`} value={to} onChange={e => setTo(e.target.value)}><option value="">Hand to…</option>{team.data.map(m => <option key={m.user_id} value={m.user_id}>{m.full_name}</option>)}</select>
          <Button size="sm" variant="outline" disabled={busy || !to} onClick={() => void act('transfer', to)}>Hand over</Button>
        </span>}
      </div>
      <ErrorNote error={error} />
    </header>
    {messages.isPending ? <div className="flex-1 px-4"><Loading /></div> : <MessageList messages={messages.data ?? []} me="staff" otherReadAt={c.customer_read_at} typingName={p === 'typing' ? c.customer_name || 'Customer' : null} />}
    <ErrorNote error={messages.error} />
    {resolved && <p className="border-t border-border bg-muted/40 px-4 py-2 text-center text-xs text-muted-foreground">This chat is resolved. Replying reopens it.</p>}
    <Composer onSend={async body => { await sendChat(c.id, body); await refresh(); }} onTyping={onTyping} placeholder={c.assigned_to && c.assigned_to !== uid ? `Reply (chat is with ${c.assigned_name})…` : 'Reply…'} />
  </section>;
}
