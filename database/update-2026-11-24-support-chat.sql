-- Two-way Support chat from every dashboard. Only adds; never removes data.
-- Anyone signed in can chat with Support; Support staff (and Admin) see every chat, the person's live status
-- (typing / in chat / online / away / offline + last seen) and read ticks. All writes go through the functions below.
BEGIN;
SET LOCAL client_min_messages = warning;

CREATE TABLE IF NOT EXISTS public.support_chats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL,
  customer_name text NOT NULL DEFAULT '',
  customer_email text NOT NULL DEFAULT '',
  started_from text NOT NULL DEFAULT '' CHECK (char_length(started_from) <= 40),
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','open','resolved')),
  assigned_to uuid,
  assigned_name text NOT NULL DEFAULT '',
  last_message_at timestamptz NOT NULL DEFAULT now(),
  last_message_preview text NOT NULL DEFAULT '',
  last_sender text NOT NULL DEFAULT 'customer' CHECK (last_sender IN ('customer','staff','system')),
  customer_seen_at timestamptz,
  customer_typing_until timestamptz,
  customer_viewing boolean NOT NULL DEFAULT false,
  customer_read_at timestamptz,
  staff_seen_at timestamptz,
  staff_typing_until timestamptz,
  staff_read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
-- One chat that is not resolved per person.
CREATE UNIQUE INDEX IF NOT EXISTS support_chats_one_active_idx ON public.support_chats (customer_id) WHERE status <> 'resolved';
CREATE INDEX IF NOT EXISTS support_chats_list_idx ON public.support_chats (status, last_message_at DESC);
CREATE INDEX IF NOT EXISTS support_chats_customer_idx ON public.support_chats (customer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.support_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id uuid NOT NULL REFERENCES public.support_chats(id) ON DELETE CASCADE,
  sender_id uuid,
  sender_kind text NOT NULL CHECK (sender_kind IN ('customer','staff','system')),
  sender_name text NOT NULL DEFAULT '',
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_chat_messages_chat_idx ON public.support_chat_messages (chat_id, created_at);
CREATE INDEX IF NOT EXISTS support_chat_messages_sender_idx ON public.support_chat_messages (sender_id, created_at DESC);

-- Read-only to signed-in people (own chats, or every chat for Support/Admin); writes only through the functions.
REVOKE ALL ON public.support_chats, public.support_chat_messages FROM PUBLIC, anon;
GRANT SELECT ON public.support_chats, public.support_chat_messages TO authenticated;
GRANT ALL ON public.support_chats, public.support_chat_messages TO service_role;
ALTER TABLE public.support_chats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_chat_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS support_chats_read ON public.support_chats;
CREATE POLICY support_chats_read ON public.support_chats FOR SELECT TO authenticated
  USING (customer_id = auth.uid() OR public.c_department_access('support'));
DROP POLICY IF EXISTS support_chat_messages_read ON public.support_chat_messages;
CREATE POLICY support_chat_messages_read ON public.support_chat_messages FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.support_chats c WHERE c.id = chat_id AND (c.customer_id = auth.uid() OR public.c_department_access('support'))));

-- Live updates (the app also refreshes every few seconds, so chat still works if this is not available).
DO $rt$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'support_chats') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.support_chats; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'support_chat_messages') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.support_chat_messages; END IF;
  END IF;
EXCEPTION WHEN others THEN RAISE WARNING 'Live chat updates not switched on: %', SQLERRM;
END $rt$;

-- Display name for a chat participant (employee/volunteer/profile name, else sign-up name, else email name).
CREATE OR REPLACE FUNCTION public.support_chat_name(_uid uuid)
 RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE n text;
BEGIN
  BEGIN n := nullif(public.person_name(_uid), 'Employee'); EXCEPTION WHEN others THEN n := NULL; END;
  IF n IS NULL THEN
    SELECT coalesce(nullif(u.raw_user_meta_data->>'full_name', ''), nullif(u.raw_user_meta_data->>'name', ''), nullif(split_part(u.email, '@', 1), ''))
      INTO n FROM auth.users u WHERE u.id = _uid;
  END IF;
  RETURN left(coalesce(n, 'Customer'), 120);
END $function$;
REVOKE ALL ON FUNCTION public.support_chat_name(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.support_chat_name(uuid) TO service_role;

-- Bell (and phone) alert helper; never blocks a message if alerts fail.
CREATE OR REPLACE FUNCTION public.support_chat_alert(_users uuid[], _title text, _body text, _link text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  INSERT INTO public.notifications (user_id, kind, title, body, link)
  SELECT DISTINCT u, 'action', left(_title, 120), left(_body, 200), _link FROM unnest(_users) u WHERE u IS NOT NULL;
EXCEPTION WHEN others THEN RAISE WARNING 'Chat alert skipped: %', SQLERRM;
END $function$;
REVOKE ALL ON FUNCTION public.support_chat_alert(uuid[], text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.support_chat_alert(uuid[], text, text, text) TO service_role;

-- Send a message. The chat's own person writes as "customer"; anyone else must be Support/Admin and writes as "staff"
-- (an unassigned chat is taken by the first Support person who replies). Without a chat id a new chat starts
-- (or the person's open chat continues).
CREATE OR REPLACE FUNCTION public.support_chat_send(_chat uuid, _body text, _from text DEFAULT '')
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE c public.support_chats; me uuid := auth.uid(); msg text := btrim(regexp_replace(coalesce(_body, ''), '[\r\n]{3,}', E'\n\n', 'g'));
  kind text; nm text; new_id uuid; fresh boolean := false; team uuid[];
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  IF char_length(msg) = 0 THEN RAISE EXCEPTION 'Write a message first' USING ERRCODE = '22023'; END IF;
  IF char_length(msg) > 2000 THEN RAISE EXCEPTION 'Message is too long (2000 characters at most)' USING ERRCODE = '22023'; END IF;
  IF (SELECT count(*) FROM public.support_chat_messages WHERE sender_id = me AND created_at > now() - interval '1 minute') >= 20 THEN
    RAISE EXCEPTION 'Too many messages in a minute — please wait a moment' USING ERRCODE = '54000';
  END IF;
  nm := public.support_chat_name(me);

  IF _chat IS NULL THEN
    SELECT * INTO c FROM public.support_chats WHERE customer_id = me AND status <> 'resolved' FOR UPDATE;
    IF NOT FOUND THEN
      INSERT INTO public.support_chats (customer_id, customer_name, customer_email, started_from, customer_seen_at, customer_viewing, customer_read_at)
      VALUES (me, nm, coalesce((SELECT email FROM auth.users WHERE id = me), ''), left(coalesce(_from, ''), 40), now(), true, now())
      RETURNING * INTO c;
      fresh := true;
    END IF;
  ELSE
    SELECT * INTO c FROM public.support_chats WHERE id = _chat FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Chat not found' USING ERRCODE = 'P0002'; END IF;
  END IF;

  IF c.customer_id = me THEN
    kind := 'customer';
    IF c.status = 'resolved' THEN
      -- Writing again after a chat was closed starts a fresh one.
      RETURN public.support_chat_send(NULL, msg, c.started_from);
    END IF;
    UPDATE public.support_chats SET last_message_at = now(), last_message_preview = left(msg, 140), last_sender = 'customer',
      customer_seen_at = now(), customer_typing_until = NULL, customer_read_at = now(), updated_at = now() WHERE id = c.id;
  ELSE
    IF NOT public.c_department_access('support') THEN RAISE EXCEPTION 'Support access required' USING ERRCODE = '42501'; END IF;
    kind := 'staff';
    UPDATE public.support_chats SET last_message_at = now(), last_message_preview = left(msg, 140), last_sender = 'staff',
      assigned_to = coalesce(assigned_to, me), assigned_name = CASE WHEN assigned_to IS NULL THEN nm ELSE assigned_name END,
      status = 'open', resolved_at = NULL, staff_seen_at = now(), staff_typing_until = NULL, staff_read_at = now(), updated_at = now()
    WHERE id = c.id;
  END IF;

  INSERT INTO public.support_chat_messages (chat_id, sender_id, sender_kind, sender_name, body) VALUES (c.id, me, kind, nm, msg) RETURNING id INTO new_id;

  IF kind = 'staff' AND (c.customer_seen_at IS NULL OR c.customer_seen_at < now() - interval '1 minute' OR NOT c.customer_viewing) THEN
    PERFORM public.support_chat_alert(ARRAY[c.customer_id], 'Support replied', nm || ': ' || left(msg, 120), 'support-chat');
  ELSIF kind = 'customer' AND c.assigned_to IS NOT NULL AND (c.staff_seen_at IS NULL OR c.staff_seen_at < now() - interval '1 minute') THEN
    PERFORM public.support_chat_alert(ARRAY[c.assigned_to], 'New chat message', nm || ': ' || left(msg, 120), '/support-desk#s-chat');
  ELSIF kind = 'customer' AND c.assigned_to IS NULL AND fresh THEN
    SELECT array_agg(user_id) INTO team FROM public.department_staff WHERE department = 'support' AND active;
    IF team IS NOT NULL THEN PERFORM public.support_chat_alert(team, 'New Support chat', nm || ': ' || left(msg, 120), '/support-desk#s-chat'); END IF;
  END IF;
  RETURN c.id;
END $function$;

-- Heartbeat: "I am here" (every ~15 s while a dashboard is open), typing, and whether the chat window is open (marks messages seen).
CREATE OR REPLACE FUNCTION public.support_chat_ping(_chat uuid, _typing boolean DEFAULT false, _viewing boolean DEFAULT false)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE c public.support_chats; me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  -- Support with the Live chat inbox open: show as online on every chat assigned to them.
  IF public.c_department_access('support') THEN
    UPDATE public.support_chats SET staff_seen_at = now() WHERE assigned_to = me AND status <> 'resolved' AND id IS DISTINCT FROM _chat
      AND (staff_seen_at IS NULL OR staff_seen_at < now() - interval '10 seconds');
  END IF;
  IF _chat IS NULL THEN RETURN; END IF;
  SELECT * INTO c FROM public.support_chats WHERE id = _chat;
  IF NOT FOUND THEN RETURN; END IF;
  IF c.customer_id = me THEN
    UPDATE public.support_chats SET customer_seen_at = now(), customer_viewing = coalesce(_viewing, false),
      customer_typing_until = CASE WHEN _typing THEN now() + interval '6 seconds' ELSE NULL END,
      customer_read_at = CASE WHEN _viewing THEN now() ELSE customer_read_at END WHERE id = c.id;
  ELSIF public.c_department_access('support') THEN
    UPDATE public.support_chats SET staff_seen_at = now(),
      staff_typing_until = CASE WHEN _typing THEN now() + interval '6 seconds' ELSE NULL END,
      staff_read_at = CASE WHEN _viewing THEN now() ELSE staff_read_at END WHERE id = c.id;
  END IF;
END $function$;

-- Support: take a chat, hand it to another active Support person, resolve or reopen. The person may also end their own chat.
CREATE OR REPLACE FUNCTION public.support_chat_update(_chat uuid, _action text, _to uuid DEFAULT NULL)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE c public.support_chats; me uuid := auth.uid(); nm text; target uuid; tname text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  SELECT * INTO c FROM public.support_chats WHERE id = _chat FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Chat not found' USING ERRCODE = 'P0002'; END IF;
  nm := public.support_chat_name(me);
  IF c.customer_id = me AND _action = 'end' THEN
    IF c.status <> 'resolved' THEN
      UPDATE public.support_chats SET status = 'resolved', resolved_at = now(), customer_viewing = false, updated_at = now() WHERE id = c.id;
      INSERT INTO public.support_chat_messages (chat_id, sender_kind, sender_name, body) VALUES (c.id, 'system', '', nm || ' ended the chat');
    END IF;
    RETURN;
  END IF;
  IF NOT public.c_department_access('support') THEN RAISE EXCEPTION 'Support access required' USING ERRCODE = '42501'; END IF;
  IF _action IN ('take', 'transfer') THEN
    target := CASE WHEN _action = 'take' THEN me ELSE _to END;
    IF target IS NULL THEN RAISE EXCEPTION 'Choose a Support team member' USING ERRCODE = '22023'; END IF;
    IF target <> me AND NOT EXISTS (SELECT 1 FROM public.department_staff WHERE user_id = target AND department = 'support' AND active) THEN
      RAISE EXCEPTION 'That person is not active in Support' USING ERRCODE = '22023';
    END IF;
    IF c.status = 'resolved' AND EXISTS (SELECT 1 FROM public.support_chats WHERE customer_id = c.customer_id AND status <> 'resolved' AND id <> c.id) THEN
      RAISE EXCEPTION 'This person already has another open chat' USING ERRCODE = '23505';
    END IF;
    tname := public.support_chat_name(target);
    UPDATE public.support_chats SET assigned_to = target, assigned_name = tname, status = 'open', resolved_at = NULL, updated_at = now() WHERE id = c.id;
    INSERT INTO public.support_chat_messages (chat_id, sender_kind, sender_name, body)
    VALUES (c.id, 'system', '', CASE WHEN _action = 'take' THEN tname || ' joined the chat' ELSE nm || ' handed the chat to ' || tname END);
    IF target <> me THEN PERFORM public.support_chat_alert(ARRAY[target], 'Chat handed to you', c.customer_name || ': ' || c.last_message_preview, '/support-desk#s-chat'); END IF;
  ELSIF _action = 'resolve' THEN
    IF c.status <> 'resolved' THEN
      UPDATE public.support_chats SET status = 'resolved', resolved_at = now(), updated_at = now() WHERE id = c.id;
      INSERT INTO public.support_chat_messages (chat_id, sender_kind, sender_name, body) VALUES (c.id, 'system', '', nm || ' marked the chat as resolved');
    END IF;
  ELSIF _action = 'reopen' THEN
    IF c.status = 'resolved' THEN
      IF EXISTS (SELECT 1 FROM public.support_chats WHERE customer_id = c.customer_id AND status <> 'resolved' AND id <> c.id) THEN
        RAISE EXCEPTION 'This person already has another open chat' USING ERRCODE = '23505';
      END IF;
      UPDATE public.support_chats SET status = CASE WHEN assigned_to IS NULL THEN 'waiting' ELSE 'open' END, resolved_at = NULL, updated_at = now() WHERE id = c.id;
      INSERT INTO public.support_chat_messages (chat_id, sender_kind, sender_name, body) VALUES (c.id, 'system', '', nm || ' reopened the chat');
    END IF;
  ELSE
    RAISE EXCEPTION 'Unknown chat action' USING ERRCODE = '22023';
  END IF;
END $function$;

REVOKE ALL ON FUNCTION public.support_chat_send(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.support_chat_send(uuid, text, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_chat_ping(uuid, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.support_chat_ping(uuid, boolean, boolean) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_chat_update(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.support_chat_update(uuid, text, uuid) TO authenticated, service_role;
COMMIT;
