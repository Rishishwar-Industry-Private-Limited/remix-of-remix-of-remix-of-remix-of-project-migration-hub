import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { PING_MS } from '@/lib/support-chat/rules';

export type Chat = Database['public']['Tables']['support_chats']['Row'];
export type ChatMessage = Database['public']['Tables']['support_chat_messages']['Row'];

/** Re-renders every few seconds so "last seen" and typing labels stay current. */
export function useClock(stepMs = 5000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), stepMs); return () => window.clearInterval(t); }, [stepMs]);
  return now;
}

export function useVisible() {
  const [visible, setVisible] = useState(true);
  useEffect(() => { const on = () => setVisible(document.visibilityState === 'visible'); on(); document.addEventListener('visibilitychange', on); return () => document.removeEventListener('visibilitychange', on); }, []);
  return visible;
}

/** Live updates when the database sends them; the queries also poll, so chat keeps working without them. */
export function useLiveRefresh(name: string, table: 'support_chats' | 'support_chat_messages', filter: string | null, keys: QueryKey[], enabled = true) {
  const qc = useQueryClient();
  const keysRef = useRef(keys); keysRef.current = keys;
  useEffect(() => {
    if (!enabled) return;
    let timer: number | undefined;
    const bump = () => { window.clearTimeout(timer); timer = window.setTimeout(() => { for (const k of keysRef.current) void qc.invalidateQueries({ queryKey: k }); }, 300); };
    const channel = supabase.channel(`${name}-${Math.random().toString(36).slice(2, 8)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table, ...(filter ? { filter } : {}) }, bump)
      .subscribe();
    return () => { window.clearTimeout(timer); void supabase.removeChannel(channel); };
  }, [name, table, filter, enabled, qc]);
}

/** The signed-in person's latest chat with Support (open or the last resolved one). */
export function useMyChat(uid: string | null, viewing: boolean) {
  const q = useQuery({
    queryKey: ['support-chat-mine', uid], enabled: !!uid, retry: false,
    refetchInterval: viewing ? 4000 : 20_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('support_chats').select('*').eq('customer_id', uid!).order('created_at', { ascending: false }).limit(1);
      if (error) throw error; return data[0] ?? null;
    },
  });
  useLiveRefresh('my-chat', 'support_chats', uid ? `customer_id=eq.${uid}` : null, [['support-chat-mine', uid]], !!uid && !q.isError);
  return q;
}

export function useChatMessages(chatId: string | null | undefined, fast: boolean) {
  const q = useQuery({
    queryKey: ['support-chat-messages', chatId], enabled: !!chatId, refetchInterval: fast ? 4000 : 20_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('support_chat_messages').select('*').eq('chat_id', chatId!).order('created_at', { ascending: false }).limit(300);
      if (error) throw error; return [...data].reverse();
    },
  });
  useLiveRefresh('chat-messages', 'support_chat_messages', chatId ? `chat_id=eq.${chatId}` : null, [['support-chat-messages', chatId]], !!chatId);
  return q;
}

/** Support inbox: open chats plus the latest resolved ones. */
export function useInboxChats(enabled: boolean) {
  const q = useQuery({
    queryKey: ['support-chat-inbox'], enabled, refetchInterval: 6000, retry: false,
    queryFn: async () => {
      const [open, done] = await Promise.all([
        supabase.from('support_chats').select('*').neq('status', 'resolved').order('last_message_at', { ascending: false }).limit(300),
        supabase.from('support_chats').select('*').eq('status', 'resolved').order('last_message_at', { ascending: false }).limit(100),
      ]);
      if (open.error) throw open.error; if (done.error) throw done.error;
      return [...open.data, ...done.data];
    },
  });
  useLiveRefresh('chat-inbox', 'support_chats', null, [['support-chat-inbox']], enabled && !q.isError);
  return q;
}

export async function sendChat(chatId: string | null, body: string, from = '') {
  const { data, error } = await supabase.rpc('support_chat_send', { _chat: chatId as string, _body: body, _from: from } /* null starts a new chat */);
  if (error) throw error; return data;
}
export async function pingChat(chatId: string | null, typing: boolean, viewing: boolean) {
  const { error } = await supabase.rpc('support_chat_ping', { _chat: chatId as string, _typing: typing, _viewing: viewing } /* null = presence only */);
  if (error) throw error;
}
export async function updateChat(chatId: string, action: 'take' | 'transfer' | 'resolve' | 'reopen' | 'end', to?: string) {
  const { error } = await supabase.rpc('support_chat_update', { _chat: chatId, _action: action, ...(to ? { _to: to } : {}) });
  if (error) throw error;
}

/** "I am here" heartbeat while the page is visible; typing pings are sent on demand (at most every 3 s). */
export function useHeartbeat(chatId: string | null | undefined, viewing: boolean, active: boolean, allowNullChat = false) {
  const visible = useVisible();
  const lastTyping = useRef(0);
  const on = active && visible && (!!chatId || allowNullChat);
  useEffect(() => {
    if (!on) return;
    const beat = () => { void pingChat(chatId ?? null, false, viewing).catch(() => undefined); };
    beat(); const t = window.setInterval(beat, PING_MS); return () => window.clearInterval(t);
  }, [on, chatId, viewing]);
  return () => {
    if (!chatId || !on || Date.now() - lastTyping.current < 3000) return;
    lastTyping.current = Date.now(); void pingChat(chatId, true, viewing).catch(() => undefined);
  };
}
