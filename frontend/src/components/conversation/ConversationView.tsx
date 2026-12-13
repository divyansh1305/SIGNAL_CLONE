"use client";
// The right-hand pane for an open chat: header (avatar · name · 📹 📞 🔍 ⋯), pinned message bar,
// timeline, composer, select mode, and the panels that slide over it (chat settings, media, info…).
import { useCallback, useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  Ban,
  BellOff,
  ChevronLeft,
  CircleCheck,
  CircleUserRound,
  Download,
  Forward,
  Images,
  LogOut,
  MessageCircleMore,
  MoreHorizontal,
  Phone,
  Pin,
  PinOff,
  Search,
  Settings,
  Timer,
  Trash2,
  Video,
  X,
} from "@/components/iconset";
import { lastSeen, MUTE_OPTIONS, timerLabel, TIMER_OPTIONS } from "@/lib/format";
import type { Conversation, Message } from "@/lib/types";
import { useApp } from "@/store/AppStore";
import Avatar from "../Avatar";
import { avatarKind } from "../left/ConversationListItem";
import { DeleteChatDialog } from "../left/ChatListPane";
import { Dialog, MenuItem, MenuSeparator, Popover, SubMenu, useAnchor } from "../ui";
import ChatSettings, { CustomTimerModal, LeaveGroupDialog } from "./ChatSettings";
import Composer, { type ComposerHandle } from "./Composer";
import { ForwardModal, GroupLinkPanel, MediaPanel, MessageInfoPanel, PermissionsPanel, RequestsPanel } from "./Panels";
import Timeline from "./Timeline";

export function headerSubtitle(conv: Conversation): string {
  if (conv.type !== "direct" || !conv.other_user) return "";
  return conv.other_user.online ? "Online" : lastSeen(conv.other_user.last_seen_at);
}

/** Shared "Disappearing messages ›" and "Mute notifications ›" submenus (header menu + settings). */
function TimerMenuItems({ conv, close, onCustom }: { conv: Conversation; close: () => void; onCustom: () => void }) {
  const { actions } = useApp();
  const known = TIMER_OPTIONS.some((o) => o.seconds === conv.disappearing_seconds);
  return (
    <>
      {TIMER_OPTIONS.map((o) => (
        <MenuItem
          key={o.seconds}
          checked={conv.disappearing_seconds === o.seconds}
          onClick={() => {
            close();
            actions
              .updateConversation(conv.id, { disappearing_seconds: o.seconds })
              .catch((e) => actions.toast(e.message));
          }}
        >
          {o.label}
        </MenuItem>
      ))}
      <MenuItem
        checked={!known}
        onClick={() => {
          close();
          onCustom();
        }}
      >
        {known ? "Custom time…" : `Custom time (${timerLabel(conv.disappearing_seconds)})`}
      </MenuItem>
    </>
  );
}

export function MuteMenuItems({ conv, close }: { conv: Conversation; close: () => void }) {
  const { actions } = useApp();
  const set = (seconds: number) => {
    close();
    actions.updateConversation(conv.id, { mute_seconds: seconds }).catch((e) => actions.toast(e.message));
  };
  return conv.muted ? (
    <>
      <div className="menu-label">
        {conv.muted_until && new Date(conv.muted_until).getFullYear() > 9000
          ? "Muted always"
          : `Muted until ${conv.muted_until ? new Date(conv.muted_until).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : ""}`}
      </div>
      <MenuItem onClick={() => set(0)}>Unmute</MenuItem>
    </>
  ) : (
    <>
      {MUTE_OPTIONS.map((o) => (
        <MenuItem key={o.seconds} onClick={() => set(o.seconds)}>
          {o.label}
        </MenuItem>
      ))}
    </>
  );
}

export default function ConversationView({ conv }: { conv: Conversation }) {
  const { state, actions } = useApp();
  const me = state.me!;
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [image, setImage] = useState<{ url: string; name: string } | null>(null);
  const [forwarding, setForwarding] = useState<Message[] | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [customTimer, setCustomTimer] = useState(false);
  const [dialog, setDialog] = useState<null | "delete" | "leave" | "block" | "deleteSelected">(null);
  const [dragging, setDragging] = useState(false);
  const composer = useRef<ComposerHandle>(null);
  const more = useAnchor();
  const isGroup = conv.type === "group";
  const isDirect = conv.type === "direct";

  const onReply = useCallback((m: Message) => {
    setEditing(null);
    setReplyTo(m);
  }, []);
  const onEdit = useCallback((m: Message) => {
    setReplyTo(null);
    setEditing(m);
  }, []);
  const onOpenImage = useCallback((url: string, name: string) => setImage({ url, name }), []);
  const onForward = useCallback((m: Message) => setForwarding([m]), []);
  const onSelect = useCallback((m: Message) => {
    setSelecting(true);
    setSelected((s) => (s.includes(m.id) ? s.filter((x) => x !== m.id) : [...s, m.id]));
  }, []);
  const onInfo = useCallback((m: Message) => actions.set({ panel: { kind: "info", messageId: m.id } }), [actions]);
  const onEditLast = () => {
    const mine = [...(state.messages[conv.id] ?? [])]
      .reverse()
      .find((m) => m.sender?.id === me.id && m.id > 0 && !m.deleted && m.body && m.kind === "text");
    if (mine) setEditing(mine);
  };
  const soon = (what: string) => actions.toast(`${what} are coming soon`);
  const run = (fn: () => unknown) => () => {
    more.close();
    Promise.resolve(fn()).catch((e) => actions.toast((e as Error).message));
  };
  const exitSelect = () => {
    setSelecting(false);
    setSelected([]);
  };

  // Panels that replace the conversation (like Signal's slide-in panels).
  const panel = state.panel;
  if (panel?.kind === "settings") return <ChatSettings conv={conv} />;
  if (panel?.kind === "permissions") return <PermissionsPanel conv={conv} />;
  if (panel?.kind === "requests") return <RequestsPanel conv={conv} />;
  if (panel?.kind === "grouplink") return <GroupLinkPanel conv={conv} />;
  if (panel?.kind === "media")
    return <MediaPanel conv={conv} onOpenImage={onOpenImage} image={image} closeImage={() => setImage(null)} />;
  if (panel?.kind === "info") return <MessageInfoPanel conv={conv} messageId={panel.messageId} />;

  const selectedMessages = (state.messages[conv.id] ?? []).filter((m) => selected.includes(m.id));
  const unread = conv.unread_count > 0 || conv.marked_unread;

  return (
    <div
      style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, position: "relative" }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        composer.current?.addFiles(Array.from(e.dataTransfer.files));
      }}
    >
      <header className="conv-header">
        <button className="icon-btn back-btn" onClick={() => actions.set({ activeId: null })} aria-label="Back">
          <ChevronLeft size={22} />
        </button>
        <button
          className="title-btn"
          onClick={() => actions.set({ panel: { kind: "settings" } })}
          aria-label="Chat settings"
        >
          <Avatar
            name={conv.name}
            color={conv.avatar_color}
            url={conv.avatar_url}
            size={32}
            kind={avatarKind(conv)}
            online={isDirect && conv.other_user?.online}
          />
          <span style={{ minWidth: 0 }}>
            <div className="title">
              {conv.name}
              {isDirect && <CircleUserRound size={14} className="contact-badge" aria-hidden />}
              {conv.muted && <BellOff size={13} className="contact-badge" aria-label="Muted" />}
            </div>
            {(conv.disappearing_seconds > 0 || headerSubtitle(conv)) && (
              <div className="subtitle">
                {conv.disappearing_seconds > 0 && (
                  <>
                    <Timer size={12} /> {timerLabel(conv.disappearing_seconds)}
                  </>
                )}
                {conv.disappearing_seconds > 0 && headerSubtitle(conv) && " · "}
                {headerSubtitle(conv)}
              </div>
            )}
          </span>
        </button>
        <span className="spacer" />
        <div className="actions">
          {conv.type !== "note" && (
            <button
              className="icon-btn"
              onClick={() => soon("Video calls")}
              aria-label="Start a video call"
              title="Start a video call"
            >
              <Video size={22} />
            </button>
          )}
          {isDirect && (
            <button
              className="icon-btn"
              onClick={() => soon("Voice calls")}
              aria-label="Start a voice call"
              title="Start a voice call"
            >
              <Phone size={20} />
            </button>
          )}
          <button
            className="icon-btn desktop-only"
            onClick={() => actions.set({ searchScope: conv.id, leftPanel: "list", searchFocusTick: Date.now() })}
            aria-label="Search in chat"
            title="Search in chat"
          >
            <Search size={20} />
          </button>
          <button
            className={`icon-btn round ${more.rect ? "active" : ""}`}
            onClick={more.open}
            aria-label="More info"
            title="More"
          >
            <MoreHorizontal size={20} />
          </button>
        </div>
      </header>

      {more.rect && (
        <Popover anchor={more.rect} onClose={more.close} align="end">
          {!conv.ended && conv.type !== "note" && (
            <SubMenu icon={<Timer size={18} />} label="Disappearing messages">
              {(close) => (
                <TimerMenuItems
                  conv={conv}
                  close={() => (close(), more.close())}
                  onCustom={() => setCustomTimer(true)}
                />
              )}
            </SubMenu>
          )}
          {conv.type !== "note" && (
            <SubMenu icon={<BellOff size={18} />} label="Mute notifications">
              {(close) => <MuteMenuItems conv={conv} close={() => (close(), more.close())} />}
            </SubMenu>
          )}
          <MenuItem icon={<Settings size={18} />} onClick={run(() => actions.set({ panel: { kind: "settings" } }))}>
            {isGroup ? "Group settings" : "Chat settings"}
          </MenuItem>
          <MenuItem icon={<Images size={18} />} onClick={run(() => actions.set({ panel: { kind: "media" } }))}>
            All media
          </MenuItem>
          <MenuSeparator />
          <MenuItem icon={<CircleCheck size={18} />} onClick={run(() => setSelecting(true))}>
            Select messages
          </MenuItem>
          <MenuSeparator />
          <MenuItem
            icon={<MessageCircleMore size={18} />}
            onClick={run(() =>
              unread ? actions.markRead(conv.id) : actions.updateConversation(conv.id, { marked_unread: true }),
            )}
          >
            {unread ? "Mark as read" : "Mark as unread"}
          </MenuItem>
          <MenuItem
            icon={conv.pinned ? <PinOff size={18} /> : <Pin size={18} />}
            onClick={run(() => actions.updateConversation(conv.id, { pinned: !conv.pinned }))}
          >
            {conv.pinned ? "Unpin chat" : "Pin chat"}
          </MenuItem>
          <MenuItem
            icon={conv.archived ? <ArchiveRestore size={18} /> : <Archive size={18} />}
            onClick={run(async () => {
              await actions.updateConversation(conv.id, { archived: !conv.archived });
              actions.toast(conv.archived ? "Chat unarchived" : "Chat archived");
            })}
          >
            {conv.archived ? "Unarchive" : "Archive"}
          </MenuItem>
          {isDirect && (
            <MenuItem
              icon={<Ban size={18} />}
              onClick={run(() => (conv.blocked ? actions.setBlocked(conv, false) : setDialog("block")))}
            >
              {conv.blocked ? "Unblock" : "Block"}
            </MenuItem>
          )}
          <MenuItem icon={<Trash2 size={18} />} onClick={run(() => setDialog("delete"))}>
            Delete
          </MenuItem>
          {isGroup && conv.my_role && (
            <MenuItem icon={<LogOut size={18} />} onClick={run(() => setDialog("leave"))}>
              Leave group
            </MenuItem>
          )}
        </Popover>
      )}

      {conv.pinned_message && (
        <button
          className="pinned-bar"
          onClick={() => actions.set({ jump: { messageId: conv.pinned_message!.id, tick: Date.now() } })}
          aria-label="Go to pinned message"
        >
          <Pin size={16} />
          <span className="txt">
            <div className="lbl">Pinned message</div>
            <div className="body">{conv.pinned_message.body || "Attachment"}</div>
          </span>
        </button>
      )}

      <Timeline
        conv={conv}
        searchTerm={state.searchScope === conv.id ? "" : ""}
        jumpTarget={state.jump?.messageId ?? null}
        key={`${conv.id}-${state.jump?.tick ?? 0}`}
        selecting={selecting}
        selectedIds={selected}
        onReply={onReply}
        onEdit={onEdit}
        onOpenImage={onOpenImage}
        onForward={onForward}
        onSelect={onSelect}
        onInfo={onInfo}
      />

      {selecting ? (
        <div className="select-bar">
          <button className="icon-btn" onClick={exitSelect} aria-label="Cancel selection">
            <X size={20} />
          </button>
          <span className="count">{selected.length} selected</span>
          <button className="btn" disabled={!selected.length} onClick={() => setForwarding(selectedMessages)}>
            <Forward size={16} /> Forward
          </button>
          <button className="btn destructive" disabled={!selected.length} onClick={() => setDialog("deleteSelected")}>
            <Trash2 size={16} /> Delete
          </button>
        </div>
      ) : (
        <Composer
          ref={composer}
          conv={conv}
          replyTo={replyTo}
          editing={editing}
          onCancelReply={() => setReplyTo(null)}
          onCancelEdit={() => setEditing(null)}
          onEditLast={onEditLast}
        />
      )}

      {dragging && (
        <div
          className="overlay"
          style={{ position: "absolute", pointerEvents: "none", color: "#fff", fontSize: 18, fontWeight: 600 }}
        >
          Drop files to attach
        </div>
      )}
      {customTimer && <CustomTimerModal conv={conv} onClose={() => setCustomTimer(false)} />}
      {forwarding && (
        <ForwardModal
          messages={forwarding}
          onClose={() => {
            setForwarding(null);
            exitSelect();
          }}
        />
      )}
      {dialog === "delete" && <DeleteChatDialog conv={conv} onClose={() => setDialog(null)} />}
      {dialog === "leave" && <LeaveGroupDialog conv={conv} onClose={() => setDialog(null)} />}
      {dialog === "block" && (
        <Dialog
          title={`Block ${conv.name}?`}
          text="Blocked people won’t be able to call you or send you messages."
          onClose={() => setDialog(null)}
          buttons={[{ label: "Block", kind: "danger", onClick: () => actions.setBlocked(conv, true) }]}
        />
      )}
      {dialog === "deleteSelected" && (
        <Dialog
          title={`Delete ${selected.length} message${selected.length === 1 ? "" : "s"}?`}
          onClose={() => setDialog(null)}
          buttons={[
            {
              label: "Delete for me",
              kind: "danger",
              onClick: async () => {
                for (const m of selectedMessages) await actions.deleteMessage(m, "me");
                exitSelect();
              },
            },
            ...(selectedMessages.every((m) => m.sender?.id === me.id)
              ? [
                  {
                    label: "Delete for everyone",
                    kind: "danger" as const,
                    onClick: async () => {
                      for (const m of selectedMessages) await actions.deleteMessage(m, "everyone");
                      exitSelect();
                    },
                  },
                ]
              : []),
          ]}
        />
      )}
      {image && (
        <div className="lightbox" role="dialog" aria-label={image.name}>
          <div className="lightbox-top">
            <a className="icon-btn" href={image.url} download={image.name} aria-label="Save">
              <Download size={20} />
            </a>
            <button className="icon-btn" autoFocus onClick={() => setImage(null)} aria-label="Close">
              <X size={22} />
            </button>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image.url} alt={image.name} onClick={() => setImage(null)} />
        </div>
      )}
    </div>
  );
}
