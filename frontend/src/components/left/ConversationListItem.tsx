"use client";
// One row of the chat list: avatar, name, last-message preview, time, status ticks, unread badge, muted/pinned icons.
import { BellOff, Pin } from "@/components/iconset";
import { useApp } from "@/store/AppStore";
import { listTime } from "@/lib/format";
import { attachmentLabel, memberNames, plainText } from "@/lib/richtext";
import type { Attachment, Conversation, Message } from "@/lib/types";
import Avatar from "../Avatar";
import { StatusIcon } from "../Icons";

export function avatarKind(conv: Conversation) {
  return conv.type === "group" ? "group" : conv.type === "note" ? "note" : "person";
}

/** The grey line under a chat's name, as Signal writes it. */
function previewText(m: Message | null, conv: Conversation, myId: number): string {
  if (!m) return conv.type === "group" ? "" : "";
  if (m.kind === "system") return m.body;
  if (m.deleted) return m.sender?.id === myId ? "You deleted this message." : "This message was deleted.";
  const att =
    m.attachments[0] ??
    (m.localPreviews?.[0] && { mime_type: m.localPreviews[0].type, file_name: m.localPreviews[0].name });
  const media = att ? attachmentLabel(att as Attachment) : "";
  const text = plainText(m.body, memberNames(conv));
  const body = m.sticker
    ? "Sticker"
    : m.gif
      ? "GIF"
      : m.poll
        ? `Poll: ${m.poll.question}`
        : m.shared_contact
          ? `Contact: ${m.shared_contact.display_name}`
          : m.view_once
            ? "View-once media"
            : text
              ? media && !media.startsWith("📎")
                ? `${media.split(" ")[0]} ${text}`
                : text
              : media;
  const mine = m.sender?.id === myId;
  if (conv.type === "group" && !mine && m.sender) return `${m.sender.display_name.split(" ")[0]}: ${body}`;
  return body;
}

export default function ConversationListItem({
  conv,
  selected,
  onContextMenu,
}: {
  conv: Conversation;
  selected: boolean;
  onContextMenu?: (e: React.MouseEvent) => void;
}) {
  const { state, actions } = useApp();
  const me = state.me!;
  const typers = (state.typing[conv.id] ?? []).filter((u) => u !== me.id);
  const last = conv.last_message;
  const mine = last?.sender?.id === me.id && last.kind === "text" && !last.deleted;
  const unread = conv.unread_count > 0;

  return (
    <button
      className={`conv-row ${selected ? "selected" : ""}`}
      onClick={() => actions.openConversation(conv.id)}
      onContextMenu={onContextMenu}
      aria-current={selected}
      aria-label={`${conv.name}${unread ? `, ${conv.unread_count} unread` : ""}`}
    >
      <Avatar
        name={conv.name}
        color={conv.avatar_color}
        url={conv.avatar_url}
        size={48}
        kind={avatarKind(conv)}
        online={conv.type === "direct" && conv.other_user?.online}
      />
      <span className="body">
        <span className="line">
          <span className="name">{conv.name}</span>
          {conv.muted && <BellOff size={13} className="muted" aria-label="Muted" />}
          <span className="time">{last ? listTime(last.created_at) : ""}</span>
        </span>
        <span className="line">
          {typers.length ? (
            <span className="preview">
              <span className="typing-dots" aria-label="typing">
                <span />
                <span />
                <span />
              </span>
            </span>
          ) : (
            <span className="preview">{previewText(last, conv, me.id)}</span>
          )}
          <span className="side">
            {conv.pinned && <Pin size={13} aria-label="Pinned" />}
            {!typers.length && mine && !unread && <StatusIcon status={last!.status} size={13} />}
            {unread ? (
              <span className={`badge ${conv.muted ? "gray" : ""}`}>{conv.unread_count}</span>
            ) : conv.marked_unread ? (
              <span className="dot-badge" aria-label="Marked unread" />
            ) : null}
          </span>
        </span>
      </span>
    </button>
  );
}
