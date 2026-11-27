import { useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import * as Dialog from '@radix-ui/react-dialog';
import { MessageCircle, Send, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { askPortalAssistant } from '@/lib/assistant/assistant.functions';
import { messageSchema, suggestions, type Action, type Answer } from '@/lib/assistant/rules';
import { findArticle } from '@/lib/help/search';

type Props = { dash: string | null; items: { key: string; label: string }[]; onOpen: (key: string) => void };
type Message = { role: 'user' | 'assistant'; content: string; actions?: Action[] };

/** Account isolation also prevents another staff member inheriting a chat on shared devices. */
export function PortalAssistant(props: Props) {
  const [uid, setUid] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void supabase.auth.getSession().then(({ data }) => { if (live) setUid(data.session?.user.id ?? null); });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => { if (live) setUid(session?.user.id ?? null); });
    return () => { live = false; data.subscription.unsubscribe(); };
  }, []);
  return uid ? <AssistantChat key={`${uid}:${props.dash}`} {...props} uid={uid} /> : null;
}
function AssistantChat({ dash, items, onOpen, uid }: Props & { uid: string }) {
  const ask = useServerFn(askPortalAssistant);
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const generation = useRef(0);
  const sending = useRef(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const storageKey = `riloyd-assistant:${uid}:${dash ?? 'dashboard'}`;
  useEffect(() => {
    try {
      const raw: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? '[]');
      if (Array.isArray(raw)) setMessages(raw.slice(-40).flatMap(m => {
        const parsed = messageSchema.safeParse(m);
        // Persist only text, not executable actions from untrusted storage.
        return parsed.success ? [parsed.data] : [];
      }));
    } catch { /* storage can be unavailable */ }
    setLoaded(true);
    return () => { generation.current++; sending.current = false; };
  }, [storageKey]);
  useEffect(() => {
    if (!loaded) return;
    try { sessionStorage.setItem(storageKey, JSON.stringify(messages.slice(-40).map(({ role, content }) => ({ role, content })))); } catch { /* chat still works without storage */ }
  }, [messages, loaded, storageKey]);
  useEffect(() => { if (open) bottom.current?.scrollIntoView({ block: 'nearest' }); }, [messages, busy, open]);

  function reset() {
    generation.current++;
    sending.current = false;
    setMessages([]); setInput(''); setError(''); setBusy(false);
    try { sessionStorage.removeItem(storageKey); } catch { /* optional storage */ }
    inputRef.current?.focus();
  }
  async function send(text = input) {
    const content = text.trim();
    if (!content || content.length > 2000 || sending.current || !loaded) return;
    sending.current = true;
    const request = ++generation.current;
    const next: Message[] = [...messages, { role: 'user' as const, content }].slice(-40);
    setMessages(next); setInput(''); setBusy(true); setError('');
    try {
      const answer: Answer = await ask({ data: { dash, menu: items.slice(0, 80), messages: next.slice(-12).map(({ role, content }) => ({ role, content })) } });
      if (request === generation.current) setMessages([...next, { role: 'assistant' as const, content: answer.reply, actions: answer.actions }].slice(-40));
    } catch {
      if (request === generation.current) { setError('Could not send. Please check your connection or sign in again, then retry.'); setInput(content); }
    } finally {
      if (request === generation.current) { sending.current = false; setBusy(false); inputRef.current?.focus(); }
    }
  }
  function run(action: Action) {
    if (action.type === 'open_section') {
      if (!items.some(m => m.key === action.key)) return;
      onOpen(action.key);
    } else {
      if (!findArticle(action.slug)) return;
      onOpen('help-centre');
    }
    setOpen(false);
  }
  return <Dialog.Root open={open} onOpenChange={setOpen}>
    <Dialog.Trigger asChild>
      <Button className="fixed right-4 bottom-[calc(env(safe-area-inset-bottom)+1rem)] z-40 size-12 rounded-full shadow-lg" aria-label="Open RILOYD assistant">
        <MessageCircle className="size-5" aria-hidden="true" />
      </Button>
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Content onOpenAutoFocus={event => { event.preventDefault(); inputRef.current?.focus(); }}
        className="dash-card fixed inset-x-0 bottom-0 z-40 flex h-[min(85dvh,640px)] flex-col rounded-t-2xl border bg-background text-foreground shadow-xl outline-none sm:inset-x-auto sm:right-4 sm:bottom-[calc(env(safe-area-inset-bottom)+4.5rem)] sm:w-[380px] sm:rounded-xl">
        <header className="flex items-center justify-between gap-2 border-b p-4">
          <div><Dialog.Title className="text-sm font-semibold">RILOYD assistant</Dialog.Title>
            <Dialog.Description className="text-xs text-muted-foreground">Guidance for your current dashboard</Dialog.Description></div>
          <Button size="sm" variant="ghost" onClick={reset}>New chat</Button>
          <Dialog.Close asChild><Button size="icon" variant="ghost" aria-label="Close assistant"><X className="size-4" aria-hidden="true" /></Button></Dialog.Close>
        </header>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4" role="log" aria-label="Assistant conversation" aria-live="polite" aria-relevant="additions text">
          <p className="text-sm">Hi! I can explain this dashboard and help you find a section. What would you like to do?</p>
          {!messages.length && <div className="flex flex-wrap gap-2">{suggestions(dash, items).map(s => <button key={s} type="button" disabled={busy || !loaded} onClick={() => void send(s)} className="rounded-full border px-3 py-2 text-left text-xs hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">{s}</button>)}</div>}
          {messages.map((m, i) => <div key={i} className={`rounded-lg p-3 text-sm ${m.role === 'user' ? 'ml-6 bg-primary/10' : 'mr-2 bg-muted'}`}>
            <p className="mb-1 text-xs font-medium text-muted-foreground">{m.role === 'user' ? 'You' : 'Assistant'}</p>
            <p className="whitespace-pre-wrap break-words">{m.content}</p>
            {!!m.actions?.length && <div className="mt-2 flex flex-wrap gap-2">{m.actions.map((a, index) => {
              const label = a.type === 'open_section' ? items.find(item => item.key === a.key)?.label : findArticle(a.slug)?.title;
              return label ? <Button key={index} variant="outline" size="sm" className="h-auto max-w-full whitespace-normal text-left" onClick={() => run(a)}>Open {label}</Button> : null;
            })}</div>}
          </div>)}
          {busy && <p role="status" className="text-sm text-muted-foreground">Thinking…</p>}
          <div ref={bottom} />
        </div>
        <form className="space-y-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]" onSubmit={event => { event.preventDefault(); void send(); }}>
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
          <label htmlFor="portal-assistant-message" className="sr-only">Message the assistant</label>
          <div className="flex items-end gap-2">
            <textarea id="portal-assistant-message" ref={inputRef} value={input} maxLength={2000} rows={2} placeholder="Ask about your dashboard…" onChange={event => setInput(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); } }} className="min-w-0 flex-1 resize-none rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
            <Button type="submit" size="icon" aria-label="Send message" disabled={busy || !loaded || !input.trim()}><Send className="size-4" aria-hidden="true" /></Button>
          </div>
          <p className="text-xs text-muted-foreground">AI answers can be wrong. Verify important steps. Don’t share contact or bank details. Help buttons open Help Centre; search the article title there.</p>
        </form>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
