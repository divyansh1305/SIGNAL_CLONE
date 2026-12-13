"use client";
/**
 * Global app state (React context + reducer) and the WebSocket connection.
 *
 * Components read state with `useApp()` and call the functions in `actions`.
 * The reducer is the single place where server events change the state, so
 * the REST responses and the real-time events always go through the same code.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, type ReactNode } from "react";
import { api, tokenStore, WS_URL } from "@/lib/api";
import type { Conversation, Me, Message, MessageStatus, ServerEvent, StoryGroup, User } from "@/lib/types";
import { attachmentLabel, memberNames, mentionsUser, plainText } from "@/lib/richtext";
import { sounds } from "@/lib/sounds";
import { CHAT_COLORS } from "@/lib/format";
import { prepareForSending } from "@/lib/media";

// ---------------------------------------------------------------- settings

export type Theme = "system" | "light" | "dark";
export type Settings = {
  theme: Theme;
  zoom: number; // Appearance > Zoom level
  notifications: boolean;
  notificationContent: "name-content" | "name" | "none"; // Notifications > Show
  notificationSound: boolean;
  readReceipts: boolean;
  typingIndicators: boolean;
  enterToSend: boolean;
  skinTone: number;
  /** Placeholder switches on settings pages that only need to remember their value. */
  extra: Record<string, boolean | string>;
};
const DEFAULT_SETTINGS: Settings = {
  theme: "system",
  zoom: 1,
  notifications: true,
  notificationContent: "name-content",
  notificationSound: false,
  readReceipts: true,
  typingIndicators: true,
  enterToSend: true,
  skinTone: 0,
  extra: {},
};
const SETTINGS_KEY = "signal-clone-settings";

// ---------------------------------------------------------------- state

export type View = "chats" | "calls" | "stories" | "settings";
export type LeftPanel = "list" | "newChat" | "newGroup" | "findByPhone" | "findByUsername" | "archived";
export type Toast = { id: number; text: string; action?: { label: string; run: () => void } };
/** What the right-hand pane shows on top of the open chat. */
export type Panel =
  | null
  | { kind: "settings" }
  | { kind: "permissions" }
  | { kind: "requests" }
  | { kind: "grouplink" }
  | { kind: "media" }
  | { kind: "info"; messageId: number };

type State = {
  status: "loading" | "signedOut" | "needsProfile" | "ready";
  me: Me | null;
  conversations: Record<number, Conversation>;
  messages: Record<number, Message[]>;
  hasMore: Record<number, boolean>;
  typing: Record<number, number[]>; // conversation id -> user ids currently typing
  activeId: number | null;
  view: View;
  leftPanel: LeftPanel;
  panel: Panel;
  navCollapsed: boolean; // "Hide tabs"
  searchScope: number | null; // chat id when the chat list is in "Search chat" mode
  jump: { messageId: number; tick: number } | null; // ask the open timeline to scroll to a message
  shortcutsOpen: boolean;
  searchFocusTick: number; // bump to focus the chat-list search box
  toasts: Toast[];
  settings: Settings;
  connected: boolean;
  stories: StoryGroup[];
  /** story viewer: whose stories, which one */
  storyOpen: { authorId: number; index: number } | null;
};

const initialState: State = {
  status: "loading",
  me: null,
  conversations: {},
  messages: {},
  hasMore: {},
  typing: {},
  activeId: null,
  view: "chats",
  leftPanel: "list",
  panel: null,
  navCollapsed: false,
  searchScope: null,
  jump: null,
  shortcutsOpen: false,
  searchFocusTick: 0,
  toasts: [],
  settings: DEFAULT_SETTINGS,
  connected: false,
  stories: [],
  storyOpen: null,
};

type Action =
  | { type: "auth"; status: State["status"]; me: Me | null }
  | { type: "conversations"; list: Conversation[] }
  | { type: "conversation"; conversation: Conversation }
  | { type: "removeConversation"; id: number }
  | { type: "history"; id: number; list: Message[]; prepend: boolean }
  | { type: "upsertMessage"; message: Message; fromOthers?: boolean }
  | { type: "status"; conversationId: number; messageId: number; status: MessageStatus }
  | { type: "failMessage"; conversationId: number; clientId: string }
  | { type: "removeMessage"; conversationId: number; messageId: number }
  | { type: "typing"; conversationId: number; userId: number; typing: boolean }
  | { type: "presence"; userId: number; online: boolean; lastSeen: string }
  | { type: "read"; conversationId: number; lastRead: number }
  | { type: "set"; patch: Partial<State> }
  | { type: "settings"; patch: Partial<Settings> }
  | { type: "toast"; toast: Toast }
  | { type: "dismissToast"; id: number };

const STATUS_RANK: Record<string, number> = { failed: 0, sending: 1, sent: 2, delivered: 3, read: 4 };

/** Receipts can arrive before the HTTP response that created the message, so never downgrade a status. */
function bestStatus(a: MessageStatus | null, b: MessageStatus | null) {
  if (!a || !b) return b ?? a;
  return STATUS_RANK[a] > STATUS_RANK[b] ? a : b;
}

/** Insert or replace a message, matching optimistic copies by client_id. */
function mergeMessage(list: Message[], m: Message): Message[] {
  const i = list.findIndex((x) => x.id === m.id || (m.client_id && x.client_id === m.client_id));
  if (i >= 0) {
    const copy = list.slice();
    const old = list[i];
    // Keep local image previews (avoids a flicker while the real file loads).
    copy[i] = {
      ...m,
      localPreviews: old.localPreviews,
      status: old.id > 0 ? bestStatus(old.status, m.status) : m.status,
    };
    return copy;
  }
  const out = [...list, m];
  // Real messages are ordered by id; optimistic ones (negative ids) stay last.
  out.sort((a, b) => (a.id < 0 ? Infinity : a.id) - (b.id < 0 ? Infinity : b.id));
  return out;
}

function reducer(state: State, a: Action): State {
  switch (a.type) {
    case "auth":
      return { ...state, status: a.status, me: a.me };

    case "conversations":
      return { ...state, conversations: Object.fromEntries(a.list.map((c) => [c.id, c])) };

    case "conversation":
      return { ...state, conversations: { ...state.conversations, [a.conversation.id]: a.conversation } };

    case "removeConversation": {
      const conversations = { ...state.conversations };
      delete conversations[a.id];
      return { ...state, conversations, activeId: state.activeId === a.id ? null : state.activeId, panel: null };
    }

    case "history": {
      const existing = state.messages[a.id] ?? [];
      const list = a.prepend
        ? [...a.list, ...existing]
        : a.list.reduce(
            mergeMessage,
            existing.filter((m) => m.id < 0),
          );
      return {
        ...state,
        messages: { ...state.messages, [a.id]: list },
        hasMore: { ...state.hasMore, [a.id]: a.list.length >= 50 },
      };
    }

    case "upsertMessage": {
      const m = a.message;
      const cid = m.conversation_id;
      const conv = state.conversations[cid];
      const list = state.messages[cid];
      const messages = list ? { ...state.messages, [cid]: mergeMessage(list, m) } : state.messages;
      if (!conv) return { ...state, messages };
      const isNewer = !conv.last_message || m.id >= conv.last_message.id || m.id < 0;
      const isLastSame =
        conv.last_message &&
        (conv.last_message.id === m.id || (m.client_id && conv.last_message.client_id === m.client_id));
      const updated: Conversation = {
        ...conv,
        last_message: isLastSame
          ? { ...m, status: conv.last_message!.id > 0 ? bestStatus(conv.last_message!.status, m.status) : m.status }
          : isNewer
            ? m
            : conv.last_message,
        last_activity_at: isNewer && !isLastSame ? m.created_at : conv.last_activity_at,
        unread_count: a.fromOthers ? conv.unread_count + 1 : conv.unread_count,
        archived: a.fromOthers && !conv.muted ? false : conv.archived,
      };
      const typing = m.sender
        ? { ...state.typing, [cid]: (state.typing[cid] ?? []).filter((u) => u !== m.sender!.id) }
        : state.typing;
      return { ...state, messages, typing, conversations: { ...state.conversations, [cid]: updated } };
    }

    case "status": {
      const patch = (m: Message) => (m.id === a.messageId ? { ...m, status: a.status } : m);
      const conv = state.conversations[a.conversationId];
      return {
        ...state,
        messages: state.messages[a.conversationId]
          ? { ...state.messages, [a.conversationId]: state.messages[a.conversationId].map(patch) }
          : state.messages,
        conversations: conv?.last_message
          ? { ...state.conversations, [conv.id]: { ...conv, last_message: patch(conv.last_message) } }
          : state.conversations,
      };
    }

    case "failMessage": {
      const list = state.messages[a.conversationId] ?? [];
      return {
        ...state,
        messages: {
          ...state.messages,
          [a.conversationId]: list.map((m) => (m.client_id === a.clientId ? { ...m, status: "failed" } : m)),
        },
      };
    }

    case "removeMessage": {
      const list = (state.messages[a.conversationId] ?? []).filter((m) => m.id !== a.messageId);
      const conv = state.conversations[a.conversationId];
      let conversations = state.conversations;
      if (conv && conv.last_message?.id === a.messageId) {
        const prev = [...list].reverse().find((m) => m.id > 0) ?? null;
        conversations = { ...conversations, [conv.id]: { ...conv, last_message: prev } };
      }
      return { ...state, messages: { ...state.messages, [a.conversationId]: list }, conversations };
    }

    case "typing": {
      const cur = state.typing[a.conversationId] ?? [];
      const next = a.typing ? Array.from(new Set([...cur, a.userId])) : cur.filter((u) => u !== a.userId);
      return { ...state, typing: { ...state.typing, [a.conversationId]: next } };
    }

    case "presence": {
      const touch = (u: User) => (u.id === a.userId ? { ...u, online: a.online, last_seen_at: a.lastSeen } : u);
      const conversations = Object.fromEntries(
        Object.values(state.conversations).map((c) => [
          c.id,
          {
            ...c,
            other_user: c.other_user ? touch(c.other_user) : null,
            members: c.members.map((m) => ({ ...m, ...touch(m) })),
          },
        ]),
      );
      return { ...state, conversations };
    }

    case "read": {
      const conv = state.conversations[a.conversationId];
      if (!conv) return state;
      return {
        ...state,
        conversations: {
          ...state.conversations,
          [conv.id]: { ...conv, unread_count: 0, last_read_message_id: a.lastRead },
        },
      };
    }

    case "set":
      return { ...state, ...a.patch };

    case "settings":
      return { ...state, settings: { ...state.settings, ...a.patch } };

    case "toast":
      return { ...state, toasts: [...state.toasts.slice(-2), a.toast] };

    case "dismissToast":
      return { ...state, toasts: state.toasts.filter((t) => t.id !== a.id) };
  }
}

// ---------------------------------------------------------------- context

type Ctx = ReturnType<typeof useAppController>;
const AppContext = createContext<Ctx | null>(null);

export function useApp(): Ctx {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const value = useAppController();
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

let tempId = -1;
const newClientId = () => `c-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function useAppController() {
  const [state, dispatch] = useReducer(reducer, initialState);
  const stateRef = useRef(state);
  stateRef.current = state;
  const wsRef = useRef<WebSocket | null>(null);
  const typingTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  // ------------------------------------------------------------ toasts
  const toast = useCallback((text: string, action?: Toast["action"]) => {
    const id = Date.now() + Math.random();
    dispatch({ type: "toast", toast: { id, text, action } });
    setTimeout(() => dispatch({ type: "dismissToast", id }), action ? 6000 : 3500);
  }, []);

  // ------------------------------------------------------------ settings (persisted locally)
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
      dispatch({ type: "settings", patch: saved });
    } catch {}
  }, []);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    dispatch({ type: "settings", patch });
    const next = { ...stateRef.current.settings, ...patch };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  }, []);

  // Apply theme + font size to <html>
  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = state.settings.theme === "dark" || (state.settings.theme === "system" && media.matches);
      root.dataset.theme = dark ? "dark" : "light";
    };
    apply();
    root.style.setProperty("--zoom", String(state.settings.zoom || 1));
    // Appearance > Chat color
    const color = CHAT_COLORS.find((c) => c.name === state.settings.extra.chatColor);
    if (color && color.name !== "Ultramarine") root.style.setProperty("--bubble-out", color.value);
    else root.style.removeProperty("--bubble-out");
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [state.settings.theme, state.settings.zoom, state.settings.extra.chatColor]);

  // ------------------------------------------------------------ socket
  const send = useCallback((event: object) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(event));
  }, []);

  const isViewing = (convId: number) =>
    stateRef.current.activeId === convId && stateRef.current.view === "chats" && document.visibilityState === "visible";

  /** Mark a chat read up to `upToId` (default: the newest message we have). */
  const markRead = useCallback(
    (convId: number, upToId?: number) => {
      const s = stateRef.current;
      const list = s.messages[convId];
      const conv = s.conversations[convId];
      const lastId = Math.max(upToId ?? 0, list?.filter((m) => m.id > 0).at(-1)?.id ?? conv?.last_message?.id ?? 0);
      if (!conv) return;
      if (conv.marked_unread) {
        // "Mark as unread" is cleared as soon as the chat is opened.
        dispatch({ type: "conversation", conversation: { ...conv, marked_unread: false } });
        api.updateConversation(convId, { marked_unread: false }).catch(() => {});
      }
      if (!lastId || (conv.unread_count === 0 && conv.last_read_message_id >= lastId)) return;
      dispatch({ type: "read", conversationId: convId, lastRead: lastId });
      // With read receipts off we still clear the badge locally, but don't tell the server.
      if (s.settings.readReceipts) send({ type: "read", conversation_id: convId, up_to_message_id: lastId });
    },
    [send],
  );

  /** Show a system notification (tab hidden) or an in-app toast, following Settings > Notifications. */
  const alert = useCallback(
    (convId: number, title: string, text: string) => {
      const s = stateRef.current.settings;
      // Notifications > Show: "Name, content…", "Name only" or "No name or content".
      const shownTitle = s.notificationContent === "none" ? "Signal Clone" : title;
      const shownText = s.notificationContent === "name-content" ? text : "New message";
      if (s.notificationSound) sounds.notify();
      if ("Notification" in window && Notification.permission === "granted" && document.visibilityState === "hidden") {
        const n = new Notification(shownTitle, { body: shownText, tag: `conv-${convId}`, silent: true });
        n.onclick = () => {
          window.focus();
          dispatch({ type: "set", patch: { activeId: convId, view: "chats" } });
        };
      } else if (document.visibilityState === "visible") {
        toast(s.notificationContent === "none" ? shownText : `${shownTitle}: ${shownText}`);
      }
    },
    [toast],
  );

  const notify = useCallback(
    (m: Message) => {
      const s = stateRef.current;
      const conv = s.conversations[m.conversation_id];
      if (!s.settings.notifications || !conv || isViewing(m.conversation_id)) return;
      if (conv.muted) {
        // Notifications > While muted: "Mentions, replies" still notifies when someone
        // @mentions you or replies to one of your messages; "None" never does.
        const meId = s.me?.id ?? 0;
        const whileMuted = (s.settings.extra.whileMuted as string) ?? "Mentions, replies";
        const forMe = mentionsUser(m.body, meId) || m.reply_to?.sender_id === meId;
        if (whileMuted === "None" || !forMe) return;
      }
      const names = memberNames(conv);
      const body = plainText(m.body, names) || (m.attachments[0] ? attachmentLabel(m.attachments[0]) : "Message");
      const title = conv.type === "group" ? conv.name : (m.sender?.display_name ?? "Signal");
      alert(conv.id, title, conv.type === "group" ? `${m.sender?.display_name}: ${body}` : body);
    },
    [alert],
  );

  /** Notifications > Reaction notifications: someone reacted to one of my messages. */
  const notifyReaction = useCallback(
    (prev: Message | undefined, next: Message) => {
      const s = stateRef.current;
      const meId = s.me?.id;
      const conv = s.conversations[next.conversation_id];
      if (!prev || !conv || next.sender?.id !== meId || !s.settings.notifications) return;
      if (s.settings.extra.reactionNotif === false || conv.muted || isViewing(conv.id)) return;
      const added = next.reactions.find(
        (r) => r.user_id !== meId && !prev.reactions.some((p) => p.user_id === r.user_id && p.emoji === r.emoji),
      );
      if (!added) return;
      const who = conv.members.find((mem) => mem.id === added.user_id)?.display_name ?? "Someone";
      const what = plainText(next.body, memberNames(conv)) || "your message";
      alert(conv.id, conv.type === "group" ? conv.name : who, `${who} reacted ${added.emoji} to: “${what}”`);
    },
    [alert],
  );

  const handleEvent = useCallback(
    (e: ServerEvent) => {
      const me = stateRef.current.me;
      switch (e.type) {
        case "message:new": {
          const fromOthers = !!e.message.sender && e.message.sender.id !== me?.id && e.message.kind === "text";
          if (!stateRef.current.conversations[e.message.conversation_id]) {
            // First message in a chat we didn't know about (e.g. someone added us to a group).
            api
              .conversations()
              .then((list) => dispatch({ type: "conversations", list }))
              .catch(() => {});
          }
          dispatch({
            type: "upsertMessage",
            message: e.message,
            fromOthers: fromOthers && !isViewing(e.message.conversation_id),
          });
          if (fromOthers) {
            send({ type: "delivered", message_ids: [e.message.id] });
            if (isViewing(e.message.conversation_id)) {
              markRead(e.message.conversation_id, e.message.id);
              if (stateRef.current.settings.extra.inChatSounds) sounds.inChat();
            } else notify(e.message);
          }
          break;
        }
        case "message:updated": {
          const prev = stateRef.current.messages[e.message.conversation_id]?.find((x) => x.id === e.message.id);
          dispatch({ type: "upsertMessage", message: e.message });
          notifyReaction(prev, e.message);
          break;
        }
        case "stories:updated":
          api
            .stories()
            .then((stories) => dispatch({ type: "set", patch: { stories } }))
            .catch(() => {});
          break;
        case "account:deleted":
          logoutLocal();
          break;
        case "message:status":
          dispatch({ type: "status", conversationId: e.conversation_id, messageId: e.message_id, status: e.status });
          break;
        case "message:expired":
          dispatch({ type: "removeMessage", conversationId: e.conversation_id, messageId: e.message_id });
          break;
        case "typing": {
          const key = `${e.conversation_id}:${e.user_id}`;
          clearTimeout(typingTimers.current[key]);
          dispatch({ type: "typing", conversationId: e.conversation_id, userId: e.user_id, typing: e.typing });
          // Safety net: clear the indicator if the "stopped typing" event never arrives.
          if (e.typing) {
            typingTimers.current[key] = setTimeout(
              () => dispatch({ type: "typing", conversationId: e.conversation_id, userId: e.user_id, typing: false }),
              6000,
            );
          }
          break;
        }
        case "presence":
          dispatch({ type: "presence", userId: e.user_id, online: e.online, lastSeen: e.last_seen_at });
          break;
        case "conversation:updated":
          dispatch({ type: "conversation", conversation: e.conversation });
          break;
        case "conversation:removed":
          if (stateRef.current.conversations[e.conversation_id]) {
            toast(`You were removed from “${stateRef.current.conversations[e.conversation_id].name}”`);
          }
          dispatch({ type: "removeConversation", id: e.conversation_id });
          break;
        case "conversation:read":
          dispatch({ type: "read", conversationId: e.conversation_id, lastRead: e.last_read_message_id });
          break;
      }
    },
    [send, markRead, notify, notifyReaction, toast],
  );

  const refresh = useCallback(async () => {
    const list = await api.conversations();
    dispatch({ type: "conversations", list });
    const active = stateRef.current.activeId;
    if (active) dispatch({ type: "history", id: active, list: await api.messages(active), prepend: false });
  }, []);

  useEffect(() => {
    if (state.status !== "ready") return;
    let closed = false;
    let retry = 0;
    let ping: ReturnType<typeof setInterval>;
    let reconnect: ReturnType<typeof setTimeout>;

    const open = () => {
      const ws = new WebSocket(`${WS_URL}?token=${tokenStore.get()}`);
      wsRef.current = ws;
      ws.onopen = () => {
        const wasReconnect = retry > 0;
        retry = 0;
        dispatch({ type: "set", patch: { connected: true } });
        ping = setInterval(() => send({ type: "ping" }), 25_000);
        if (wasReconnect) refresh().catch(() => {}); // catch up on anything missed
      };
      ws.onmessage = (msg) => {
        try {
          handleEvent(JSON.parse(msg.data));
        } catch {}
      };
      ws.onclose = (ev) => {
        clearInterval(ping);
        dispatch({ type: "set", patch: { connected: false } });
        if (closed) return;
        if (ev.code === 4401) {
          logoutLocal();
          return;
        }
        retry += 1;
        reconnect = setTimeout(open, Math.min(1000 * 2 ** retry, 15_000));
      };
    };
    open();
    return () => {
      closed = true;
      clearInterval(ping);
      clearTimeout(reconnect);
      wsRef.current?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status]);

  // Mark the open chat read when the tab becomes visible again.
  useEffect(() => {
    const onVis = () => {
      const id = stateRef.current.activeId;
      if (id && document.visibilityState === "visible") markRead(id);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [markRead]);

  // Unread badge in the tab title, e.g. "(3) Signal Clone".
  // Notifications > Badge count: unread messages or unread chats; muted chats only if allowed.
  useEffect(() => {
    const { conversations, settings } = state;
    const includeMuted = !!settings.extra.includeMuted;
    const byChats = settings.extra.badgeCount === "Unread chats";
    let n = 0;
    for (const c of Object.values(conversations)) {
      if (c.muted && !includeMuted) continue;
      const unread = c.unread_count || (c.marked_unread ? 1 : 0);
      if (unread) n += byChats ? 1 : unread;
    }
    document.title = n ? `(${n}) Signal Clone` : "Signal Clone";
  }, [state.conversations, state.settings]);

  // Notifications > Unread reminders: every 30 minutes, remind about unread messages in muted chats.
  useEffect(() => {
    if (state.status !== "ready" || !state.settings.extra.unreadReminders) return;
    const t = setInterval(() => {
      const s = stateRef.current;
      const count = Object.values(s.conversations).filter((c) => c.muted && c.unread_count > 0).length;
      if (count && s.settings.notifications) {
        alert(0, "Unread messages", `You have unread messages in ${count} muted chat${count > 1 ? "s" : ""}`);
      }
    }, 30 * 60_000);
    return () => clearInterval(t);
  }, [state.status, state.settings.extra.unreadReminders, alert]);

  // ------------------------------------------------------------ boot (session persistence)
  useEffect(() => {
    if (!tokenStore.get()) {
      dispatch({ type: "auth", status: "signedOut", me: null });
      return;
    }
    api
      .me()
      .then(async (me) => {
        if (!me.display_name) return dispatch({ type: "auth", status: "needsProfile", me });
        dispatch({ type: "conversations", list: await api.conversations() });
        dispatch({ type: "auth", status: "ready", me });
      })
      .catch(() => {
        tokenStore.clear();
        dispatch({ type: "auth", status: "signedOut", me: null });
      });
  }, []);

  function logoutLocal() {
    tokenStore.clear();
    dispatch({ type: "set", patch: { ...initialState, status: "signedOut", settings: stateRef.current.settings } });
  }

  // ------------------------------------------------------------ actions
  const actions = useMemo(
    () => ({
      toast,
      updateSettings,
      markRead,
      set: (patch: Partial<State>) => dispatch({ type: "set", patch }),

      async signedIn(token: string, me: Me, needsProfile: boolean) {
        tokenStore.set(token);
        if (needsProfile) return dispatch({ type: "auth", status: "needsProfile", me });
        dispatch({ type: "conversations", list: await api.conversations() });
        dispatch({ type: "auth", status: "ready", me });
      },

      /** Create the PIN during registration (keeps the "set up your profile" status). */
      async setPin(pin: string, alphanumeric: boolean) {
        const me = await api.setPin(pin, alphanumeric);
        dispatch({ type: "set", patch: { me } });
      },

      async finishProfile(data: Parameters<typeof api.updateMe>[0]) {
        const me = await api.updateMe(data);
        dispatch({ type: "conversations", list: await api.conversations() });
        dispatch({ type: "auth", status: "ready", me });
      },

      async updateProfile(data: Parameters<typeof api.updateMe>[0]) {
        const me = await api.updateMe(data);
        dispatch({ type: "auth", status: "ready", me });
        return me;
      },

      async deleteAccount(phone: string) {
        await api.deleteAccount(phone);
        localStorage.removeItem(SETTINGS_KEY);
        logoutLocal();
      },

      async logout() {
        try {
          await api.logout();
        } catch {}
        wsRef.current?.close();
        logoutLocal();
      },

      async openConversation(id: number) {
        dispatch({ type: "set", patch: { activeId: id, view: "chats", leftPanel: "list", panel: null } });
        try {
          const list = await api.messages(id);
          dispatch({ type: "history", id, list, prepend: false });
          markRead(id);
        } catch (e) {
          toast((e as Error).message);
        }
      },

      async loadOlder(id: number) {
        const first = stateRef.current.messages[id]?.find((m) => m.id > 0);
        if (!first || !stateRef.current.hasMore[id]) return;
        const list = await api.messages(id, first.id);
        dispatch({ type: "history", id, list, prepend: true });
      },

      async startDirect(userId: number) {
        const conv = await api.openDirect(userId);
        dispatch({ type: "conversation", conversation: conv });
        await actions.openConversation(conv.id);
      },

      async createGroup(data: {
        name: string;
        member_ids: number[];
        avatar_url?: string | null;
        disappearing_seconds?: number;
      }) {
        const conv = await api.createGroup(data);
        dispatch({ type: "conversation", conversation: conv });
        await actions.openConversation(conv.id);
      },

      async loadStories() {
        dispatch({ type: "set", patch: { stories: await api.stories() } });
      },

      /** Reply to a story: a direct message to its author that shows the story preview. */
      async replyToStory(authorId: number, storyId: number, text: string) {
        const conv = await api.openDirect(authorId);
        dispatch({ type: "conversation", conversation: conv });
        const saved = await api.send(conv.id, { body: text, client_id: newClientId(), story_reply_id: storyId });
        dispatch({ type: "upsertMessage", message: saved });
      },

      /** Put a conversation returned by an API call into the store. */
      upsertConversation(conv: Conversation) {
        dispatch({ type: "conversation", conversation: conv });
      },

      /** Re-fetch one conversation (after member/permission changes made through the API directly). */
      async reloadConversation(id: number) {
        dispatch({ type: "conversation", conversation: await api.conversation(id) });
      },

      async updateConversation(id: number, data: Record<string, unknown>) {
        const conv = await api.updateConversation(id, data);
        dispatch({ type: "conversation", conversation: conv });
        return conv;
      },

      /** Optimistic send: show the message as "sending" right away, swap in the server copy after. */
      async sendMessage(
        convId: number,
        body: string,
        opts: {
          replyTo?: Message | null;
          files?: File[];
          linkPreview?: Message["link_preview"];
          sticker?: string;
          sharedContact?: User;
          viewOnce?: boolean;
          gif?: { url: string; width: number; height: number };
        } = {},
      ) {
        const s = stateRef.current;
        const me = s.me!;
        const clientId = newClientId();
        const files = opts.files ?? [];
        if (s.settings.extra.inChatSounds) sounds.inChat();
        const optimistic: Message = {
          id: tempId--,
          conversation_id: convId,
          client_id: clientId,
          kind: "text",
          sender: me,
          body,
          deleted: false,
          forwarded: false,
          pinned_at: null,
          reply_to: opts.replyTo
            ? {
                id: opts.replyTo.id,
                sender_id: opts.replyTo.sender?.id ?? null,
                sender_name: opts.replyTo.sender?.display_name ?? "",
                body: opts.replyTo.body,
                deleted: false,
                attachment: opts.replyTo.attachments[0] ?? null,
              }
            : null,
          attachments: [],
          reactions: [],
          created_at: new Date().toISOString(),
          edited_at: null,
          expires_at: null,
          status: "sending",
          link_preview: opts.linkPreview ?? null,
          sticker: opts.sticker ?? null,
          gif: opts.gif ?? null,
          story_reply: null,
          shared_contact: opts.sharedContact ?? null,
          view_once: opts.viewOnce ? { opened: false } : null,
          poll: null,
          localPreviews: files.map((f) => ({ name: f.name, type: f.type, url: URL.createObjectURL(f) })),
        };
        dispatch({ type: "upsertMessage", message: optimistic });
        try {
          const quality = (s.settings.extra.mediaQuality as string) ?? "Standard";
          const ready = await Promise.all(files.map((f) => prepareForSending(f, quality)));
          const uploaded = await Promise.all(ready.map((f) => api.upload(f)));
          const saved = await api.send(convId, {
            body,
            reply_to_id: opts.replyTo?.id ?? null,
            attachment_ids: uploaded.map((a) => a.id),
            client_id: clientId,
            link_preview: opts.linkPreview ?? null,
            sticker: opts.sticker,
            shared_user_id: opts.sharedContact?.id,
            view_once: opts.viewOnce,
            gif: opts.gif,
          });
          dispatch({ type: "upsertMessage", message: saved });
        } catch (e) {
          dispatch({ type: "failMessage", conversationId: convId, clientId });
          toast((e as Error).message || "Message failed to send");
        }
      },

      async createPoll(convId: number, question: string, options: string[], allowMultiple: boolean) {
        const saved = await api.createPoll(convId, {
          question,
          options,
          allow_multiple: allowMultiple,
          client_id: newClientId(),
        });
        dispatch({ type: "upsertMessage", message: saved });
      },

      async vote(m: Message, optionIds: number[]) {
        try {
          dispatch({ type: "upsertMessage", message: await api.vote(m.poll!.id, optionIds) });
        } catch (e) {
          toast((e as Error).message);
        }
      },

      async endPoll(m: Message) {
        dispatch({ type: "upsertMessage", message: await api.endPoll(m.poll!.id) });
      },

      /** Open view-once media: returns one-time URLs; the message then shows as "Viewed". */
      async openViewOnce(m: Message) {
        const res = await api.openViewOnce(m.id);
        dispatch({ type: "upsertMessage", message: { ...m, view_once: { opened: true }, attachments: [] } });
        return res.attachments;
      },

      async retryMessage(m: Message) {
        dispatch({ type: "removeMessage", conversationId: m.conversation_id, messageId: m.id });
        await actions.sendMessage(m.conversation_id, m.body);
      },

      async editMessage(m: Message, body: string) {
        const saved = await api.edit(m.id, body);
        dispatch({ type: "upsertMessage", message: saved });
      },

      async deleteMessage(m: Message, scope: "me" | "everyone") {
        await api.remove(m.id, scope);
        if (scope === "me") dispatch({ type: "removeMessage", conversationId: m.conversation_id, messageId: m.id });
      },

      async deleteChat(id: number) {
        await api.deleteChat(id);
        dispatch({ type: "history", id, list: [], prepend: false });
        dispatch({ type: "conversation", conversation: await api.conversation(id) });
      },

      async setBlocked(conv: Conversation, blocked: boolean) {
        if (!conv.other_user) return;
        if (blocked) await api.block(conv.other_user.id);
        else await api.unblock(conv.other_user.id);
        dispatch({ type: "conversation", conversation: await api.conversation(conv.id) });
      },

      async pinMessage(m: Message, pin: boolean) {
        if (pin) await api.pin(m.id);
        else await api.unpin(m.id);
      },

      async react(m: Message, emoji: string) {
        const mine = m.reactions.find((r) => r.user_id === stateRef.current.me?.id);
        if (mine?.emoji === emoji) await api.unreact(m.id);
        else await api.react(m.id, emoji);
      },

      sendTyping(convId: number, typing: boolean) {
        if (stateRef.current.settings.typingIndicators) send({ type: "typing", conversation_id: convId, typing });
      },

      async refresh() {
        await refresh();
      },
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }),
    [toast, updateSettings, markRead, send, refresh],
  );

  return { state, actions };
}
