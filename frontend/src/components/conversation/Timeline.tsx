"use client";
// Scrollable message list: the header card, day separators, grouping, unread line, system
// notices, typing bubble, infinite scroll upwards and the "jump to latest" button.
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Info, LogOut, Pin, Timer, Users } from "@/components/iconset";
import { dayKey, dayLabel, parse } from "@/lib/format";
import type { Conversation, Message } from "@/lib/types";
import { useApp } from "@/store/AppStore";
import Avatar from "../Avatar";
import { avatarKind } from "../left/ConversationListItem";
import MessageBubble, { type BubbleHandlers } from "./MessageBubble";

const GROUP_GAP_MS = 3 * 60 * 1000;

function canGroup(a: Message | undefined, b: Message | undefined) {
  if (!a || !b || a.kind !== "text" || b.kind !== "text") return false;
  if (a.sender?.id !== b.sender?.id || a.reactions.length) return false;
  if (dayKey(a.created_at) !== dayKey(b.created_at)) return false;
  return Math.abs(parse(b.created_at).getTime() - parse(a.created_at).getTime()) < GROUP_GAP_MS;
}

function SystemIcon({ text }: { text: string }) {
  if (/disappearing/.test(text)) return <Timer size={15} />;
  if (/pinned/.test(text)) return <Pin size={15} />;
  if (/left the group|removed/.test(text)) return <LogOut size={15} />;
  if (/group|added|admin/.test(text)) return <Users size={15} />;
  return <Info size={15} />;
}

/** The bordered card at the top of every chat (avatar, name, groups in common). */
function HeroCard({ conv }: { conv: Conversation }) {
  const { state, actions } = useApp();
  const me = state.me!;
  const open = () => actions.set({ panel: { kind: "settings" } });
  let sub: React.ReactNode = null;
  if (conv.type === "group") {
    const others = conv.members.filter((m) => m.id !== me.id).map((m) => m.display_name);
    const text =
      others.length === 0
        ? "You"
        : others.length <= 2
          ? `${others.join(", ")} and you`
          : `${others.slice(0, 2).join(", ")} and ${others.length - 1} others`;
    sub = (
      <div className="hero-sub">
        <Users size={14} /> {text}
      </div>
    );
  } else if (conv.type === "direct") {
    const common = conv.groups_in_common;
    sub = (
      <div className="hero-sub">
        <Users size={14} />{" "}
        {common.length === 0
          ? "No groups in common"
          : common.length === 1
            ? `Member of ${common[0].name}`
            : `Member of ${common[0].name} and ${common.length - 1} other${common.length > 2 ? "s" : ""}`}
      </div>
    );
  } else {
    sub = <div className="hero-sub muted">Add notes to yourself. They stay on this account only.</div>;
  }
  return (
    <div className="hero-wrap">
      <div className="hero">
        <div className="hero-avatar-wrap">
          <Avatar name={conv.name} color={conv.avatar_color} url={conv.avatar_url} size={80} kind={avatarKind(conv)} />
        </div>
        <button className="hero-name-btn" onClick={open}>
          <span className="hero-name">{conv.name}</span> <ChevronRight size={18} style={{ verticalAlign: -2 }} />
        </button>
        {conv.type === "group" && conv.description && <div className="hero-about">{conv.description}</div>}
        {conv.type === "direct" && conv.other_user?.about && <div className="hero-about">{conv.other_user.about}</div>}
        {sub}
      </div>
    </div>
  );
}

type Props = Omit<BubbleHandlers, "onJump"> & {
  conv: Conversation;
  searchTerm: string;
  jumpTarget: number | null;
  selecting: boolean;
  selectedIds: number[];
};

export default function Timeline({ conv, searchTerm, jumpTarget, selecting, selectedIds, ...handlers }: Props) {
  const { state, actions } = useApp();
  const me = state.me!;
  const messages = state.messages[conv.id];
  const hasMore = state.hasMore[conv.id];
  const ref = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const prevHeight = useRef<number | null>(null);
  const [showJump, setShowJump] = useState(false);
  const [newBelow, setNewBelow] = useState(0);
  const [highlight, setHighlight] = useState<number | null>(null);
  const loadingOlder = useRef(false);

  // Remember where "unread" started when the chat was opened (so the line doesn't move).
  const [unreadFrom, setUnreadFrom] = useState<number | null>(null);
  useEffect(() => {
    setUnreadFrom(conv.unread_count > 0 ? conv.last_read_message_id : null);
    atBottom.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conv.id]);

  const typers = (state.typing[conv.id] ?? []).filter((u) => u !== me.id);
  const lastId = messages?.at(-1)?.id;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prevHeight.current !== null) {
      el.scrollTop = el.scrollHeight - prevHeight.current;
      prevHeight.current = null;
      return;
    }
    const last = messages?.at(-1);
    if (atBottom.current || last?.sender?.id === me.id) {
      el.scrollTop = el.scrollHeight;
      setNewBelow(0);
    } else if (last) {
      setNewBelow((n) => n + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastId, messages?.length, typers.length]);

  const onScroll = useCallback(async () => {
    const el = ref.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    atBottom.current = distance < 80;
    setShowJump(distance > 300);
    if (atBottom.current) {
      setNewBelow(0);
      actions.markRead(conv.id);
    }
    if (el.scrollTop < 120 && hasMore && !loadingOlder.current) {
      loadingOlder.current = true;
      prevHeight.current = el.scrollHeight;
      try {
        await actions.loadOlder(conv.id);
      } finally {
        loadingOlder.current = false;
      }
    }
  }, [actions, conv.id, hasMore]);

  const jumpTo = useCallback(
    async (id: number) => {
      let el = ref.current?.querySelector(`[data-message-id="${id}"]`);
      for (let i = 0; !el && i < 10 && state.hasMore[conv.id]; i++) {
        await actions.loadOlder(conv.id);
        await new Promise((r) => setTimeout(r, 50));
        el = ref.current?.querySelector(`[data-message-id="${id}"]`);
      }
      if (!el) return actions.toast("The original message could not be found.");
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlight(id);
      setTimeout(() => setHighlight(null), 1500);
    },
    [actions, conv.id, state.hasMore],
  );

  // Parent asks us to jump (pinned bar, search result).
  useEffect(() => {
    if (jumpTarget) jumpTo(jumpTarget);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpTarget]);

  if (!messages) {
    return (
      <div className="timeline" style={{ alignItems: "center", justifyContent: "center" }}>
        <div className="spinner" />
      </div>
    );
  }

  return (
    <>
      <div className="timeline" ref={ref} onScroll={onScroll} role="log" aria-label="Messages">
        <div className="timeline-inner">
          {!hasMore && <HeroCard conv={conv} />}

          {messages.map((m, i) => {
            const prev = messages[i - 1];
            const next = messages[i + 1];
            const showDay = !prev || dayKey(prev.created_at) !== dayKey(m.created_at);
            const firstUnreadIdx =
              unreadFrom === null
                ? -1
                : messages.findIndex((x) => x.id > unreadFrom && x.sender?.id !== me.id && x.kind === "text");
            const showUnread = i === firstUnreadIdx;
            const unreadCount = showUnread
              ? messages.filter((x) => x.id > unreadFrom! && x.sender?.id !== me.id && x.kind === "text").length
              : 0;
            return (
              <Fragment key={m.client_id ?? m.id}>
                {showDay && <div className="day-sep">{dayLabel(m.created_at)}</div>}
                {showUnread && (
                  <div className="unread-sep">
                    {unreadCount} unread message{unreadCount === 1 ? "" : "s"}
                  </div>
                )}
                {m.kind === "system" ? (
                  <div className="system-msg">
                    <SystemIcon text={m.body} />
                    {m.body}
                  </div>
                ) : (
                  <MessageBubble
                    m={m}
                    conv={conv}
                    mine={m.sender?.id === me.id}
                    groupedPrev={!showDay && !showUnread && canGroup(prev, m)}
                    groupedNext={canGroup(m, next)}
                    highlight={highlight === m.id}
                    searchTerm={searchTerm}
                    selecting={selecting}
                    selected={selectedIds.includes(m.id)}
                    onJump={jumpTo}
                    {...handlers}
                  />
                )}
              </Fragment>
            );
          })}

          {typers.length > 0 && (
            <div className="typing-row" aria-label="Typing">
              {conv.type === "group" &&
                (() => {
                  const u = conv.members.find((x) => x.id === typers[0]);
                  return u ? (
                    <Avatar name={u.display_name} color={u.avatar_color} url={u.avatar_url} size={28} />
                  ) : null;
                })()}
              <div className="typing-bubble">
                <span />
                <span />
                <span />
              </div>
            </div>
          )}
        </div>
      </div>
      {showJump && (
        <button
          className="scroll-down"
          onClick={() => ref.current?.scrollTo({ top: ref.current.scrollHeight, behavior: "smooth" })}
          aria-label="Scroll to bottom"
        >
          <ChevronDown size={22} />
          {newBelow > 0 && <span className="badge">{newBelow}</span>}
        </button>
      )}
    </>
  );
}
