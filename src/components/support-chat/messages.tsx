import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Check, CheckCheck, Loader2, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cleanMessage, MAX_MESSAGE, presenceTone, tickFor, type Presence, type Side } from '@/lib/support-chat/rules';
import type { ChatMessage } from './data';

const time = (s: string) => new Date(s).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const day = (s: string) => new Date(s).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });

export function PresenceDot({ presence, className = '' }: { presence: Presence; className?: string }) {
  const tone = presenceTone(presence);
  const color = tone === 'success' ? 'var(--dash-success)' : tone === 'warning' ? 'var(--dash-warning)' : 'var(--muted-foreground)';
  return <span aria-hidden="true" className={`inline-block size-2.5 shrink-0 rounded-full ${presence === 'typing' ? 'animate-pulse' : ''} ${className}`} style={{ background: color, opacity: tone === 'muted' ? 0.45 : 1 }} />;
}

/** Bubbles: mine on the right with ticks (one = sent, two = seen), theirs on the left, system notes centred. */
export function MessageList({ messages, me, otherReadAt, typingName }: { messages: ChatMessage[]; me: Side; otherReadAt: string | null; typingName?: string | null }) {
  const end = useRef<HTMLDivElement>(null);
  const last = messages[messages.length - 1]?.id;
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [last, typingName]);
  let lastDay = '';
  return <div role="log" aria-live="polite" aria-label="Chat messages" className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 py-4 sm:px-4">
    {messages.map(m => {
      const d = day(m.created_at); const showDay = d !== lastDay; lastDay = d;
      const mine = m.sender_kind === me;
      return <div key={m.id} className="contents">
        {showDay && <p className="my-1 self-center rounded-full bg-muted px-3 py-0.5 text-[11px] text-muted-foreground">{d}</p>}
        {m.sender_kind === 'system' ? <p className="self-center text-center text-xs text-muted-foreground">{m.body} · {time(m.created_at)}</p>
          : <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm shadow-sm ${mine ? 'self-end rounded-br-md bg-primary text-primary-foreground' : 'self-start rounded-bl-md border border-border bg-card text-card-foreground'}`}>
            {!mine && <p className="mb-0.5 text-[11px] font-semibold text-primary">{m.sender_name || (m.sender_kind === 'staff' ? 'Support' : 'Customer')}</p>}
            <p className="whitespace-pre-wrap break-words">{m.body}</p>
            <p className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${mine ? 'text-primary-foreground/80' : 'text-muted-foreground'}`}>{time(m.created_at)}
              {mine && (tickFor(m.created_at, otherReadAt) === 'seen' ? <CheckCheck className="size-3.5" aria-label="Seen" /> : <Check className="size-3.5" aria-label="Sent" />)}</p>
          </div>}
      </div>;
    })}
    {typingName && <p className="self-start rounded-2xl rounded-bl-md border border-border bg-card px-3 py-2 text-xs text-muted-foreground">{typingName} is typing…</p>}
    <div ref={end} />
  </div>;
}

/** Message box: Enter sends, Shift+Enter makes a new line. */
export function Composer({ onSend, onTyping, disabled, placeholder = 'Write a message…' }: { onSend: (body: string) => Promise<void>; onTyping?: (() => void) | undefined; disabled?: boolean | undefined; placeholder?: string | undefined }) {
  const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const send = async () => {
    const c = cleanMessage(text); if (!c.ok) { setError(c.error); return; }
    setBusy(true); setError('');
    try { await onSend(c.body); setText(''); box.current?.focus(); }
    catch (e) { setError(e instanceof Error ? e.message : (e as { message?: string })?.message ?? 'Message not sent. Please try again.'); }
    finally { setBusy(false); }
  };
  const key = (e: KeyboardEvent<HTMLTextAreaElement>) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } };
  return <div className="border-t border-border bg-background p-2 sm:p-3">
    {error && <p role="alert" className="mb-2 text-xs text-destructive">{error}</p>}
    <div className="flex items-end gap-2">
      <textarea ref={box} rows={1} value={text} maxLength={MAX_MESSAGE} disabled={disabled || busy} aria-label="Message" placeholder={placeholder}
        onChange={e => { setText(e.target.value); if (e.target.value.trim()) onTyping?.(); }} onKeyDown={key}
        className="max-h-32 min-h-10 flex-1 resize-none rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
      <Button type="button" size="icon" className="size-10 shrink-0 rounded-xl" disabled={disabled || busy || !text.trim()} onClick={() => void send()} aria-label="Send message">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
      </Button>
    </div>
  </div>;
}
