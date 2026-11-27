import { useQueryClient } from '@tanstack/react-query';
import { Headset, MessagesSquare, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ErrorNote, Loading, Pill } from '@/components/work/common';
import { isSetupMissing } from '@/lib/setup-missing';
import { chatStatusLabel, isUnread, presenceLabel, presenceOf, type ChatStatus } from '@/lib/support-chat/rules';
import { sendChat, updateChat, useChatMessages, useClock, useHeartbeat, useMyChat } from './data';
import { Composer, MessageList, PresenceDot } from './messages';

/** Chat state for the signed-in person, kept by the dashboard frame so the unread badge and "online" heartbeat work on every section. */
export function useCustomerChat(uid: string | null, viewing: boolean) {
  const chat = useMyChat(uid, viewing);
  const c = chat.data ?? null;
  const active = !!c && c.status !== 'resolved';
  const typing = useHeartbeat(active ? c.id : null, viewing, !!uid);
  const unread = !!c && !viewing && isUnread(c, 'customer');
  return { chat, unread, typing, available: !isSetupMissing(chat.error) };
}
export type CustomerChat = ReturnType<typeof useCustomerChat>;

/** Top-bar button: opens the chat; a dot shows when Support replied and the chat is not open. */
export function SupportChatButton({ state, onOpen }: { state: CustomerChat; onOpen: () => void }) {
  return <button type="button" onClick={onOpen} aria-label={state.unread ? 'Chat with Support — new reply' : 'Chat with Support'} title="Chat with Support"
    className="relative inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs font-semibold text-foreground hover:bg-muted">
    <MessagesSquare className="size-4" aria-hidden="true" /><span className="hidden 2xl:inline">Support chat</span>
    {state.unread && <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-destructive ring-2 ring-background" />}
  </button>;
}

/** Full chat window with Support inside the dashboard. */
export function SupportChatHub({ state, from, onClose }: { state: CustomerChat; from: string; onClose: () => void }) {
  const qc = useQueryClient(); const now = useClock();
  const c = state.chat.data ?? null;
  const active = !!c && c.status !== 'resolved';
  const messages = useChatMessages(c?.id, true);
  const refresh = async () => { await Promise.all([qc.invalidateQueries({ queryKey: ['support-chat-mine'] }), qc.invalidateQueries({ queryKey: ['support-chat-messages'] })]); };
  const send = async (body: string) => { await sendChat(active ? c.id : null, body, from); await refresh(); };
  const staff = c && active ? presenceOf(c.staff_seen_at, c.staff_typing_until, false, now) : null;
  const header = !c || !active ? 'Our Support team will reply here.'
    : c.assigned_to ? `${c.assigned_name || 'Support'} · ${presenceLabel(staff!, c.staff_seen_at, now)}`
    : 'Waiting for a Support team member — you will see the reply here.';

  return <section aria-label="Chat with Support" className="dash-card mx-auto flex h-[calc(100dvh-13.5rem)] min-h-[420px] max-w-3xl flex-col overflow-hidden p-0 sm:h-[calc(100dvh-12rem)]">
    <header className="flex items-center gap-3 border-b border-border px-3 py-3 sm:px-4">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Headset className="size-5" /></span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-sm font-semibold">Chat with Support {c && <Pill tone={c.status === 'resolved' ? 'muted' : c.status === 'waiting' ? 'warning' : 'success'}>{chatStatusLabel[c.status as ChatStatus] ?? c.status}</Pill>}</p>
        <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">{staff && c?.assigned_to && <PresenceDot presence={staff} />}{header}</p>
      </div>
      {active && <Button size="sm" variant="outline" onClick={() => void updateChat(c.id, 'end').then(refresh)}>End chat</Button>}
      <Button size="icon" variant="ghost" onClick={onClose} aria-label="Close chat"><X className="size-4" /></Button>
    </header>
    {state.chat.isPending ? <div className="flex-1 px-4"><Loading /></div>
      : state.chat.isError ? <div className="flex-1 p-4"><ErrorNote error={state.chat.error} /></div>
      : !c ? <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
          <MessagesSquare className="size-10 text-primary" aria-hidden="true" />
          <p className="text-base font-semibold">Need help? Talk to our Support team.</p>
          <p className="max-w-sm text-sm text-muted-foreground">Write your question below. A Support team member will reply in this chat, and you will also get a notification.</p>
        </div>
      : <MessageList messages={messages.data ?? []} me="customer" otherReadAt={c.staff_read_at} typingName={staff === 'typing' ? c.assigned_name || 'Support' : null} />}
    {c && !active && <p className="border-t border-border bg-muted/40 px-4 py-2 text-center text-xs text-muted-foreground">This chat is closed. Write below to start a new chat.</p>}
    <Composer onSend={send} onTyping={active ? state.typing : undefined} disabled={state.chat.isError} placeholder={active ? 'Write a message…' : 'Write your question…'} />
  </section>;
}
