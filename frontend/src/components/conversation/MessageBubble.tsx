"use client";
// One message: bubble, quote, attachments, metadata (time · timer · status), reaction badge,
// and the hover actions (♡+ react, reply, ⋯ menu or right-click: Forward, Edit, Select, Copy text, Pin, Info, Delete).
import { Fragment, memo, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  CircleCheck,
  Copy,
  Forward,
  Info,
  MoreHorizontal,
  Pause,
  Pencil,
  Pin,
  PinOff,
  Play,
  Reply,
  Trash2,
} from "@/components/iconset";
import { fileUrl } from "@/lib/api";
import { isJumbo, QUICK_REACTIONS } from "@/lib/emoji";
import { bubbleTime, fileSize, parse, shortCountdown } from "@/lib/format";
import { StoryThumb } from "../stories/Stories";
import { ContactCard, GifView, PollCard, StickerView, ViewOnceBubble } from "./Extras";
import { attachmentLabel, isVoice, memberNames, parse as parseRich, plainText } from "@/lib/richtext";
import type { Attachment, Conversation, Message } from "@/lib/types";
import { useApp } from "@/store/AppStore";
import Avatar from "../Avatar";
import { ReactIcon, StatusIcon, TimerIcon } from "../Icons";
import { Dialog, MenuItem, MenuSeparator, Modal, Popover, useAnchor } from "../ui";
import EmojiPicker from "./EmojiPicker";

export type BubbleHandlers = {
  onReply: (m: Message) => void;
  onEdit: (m: Message) => void;
  onJump: (id: number) => void;
  onOpenImage: (url: string, name: string) => void;
  onForward: (m: Message) => void;
  onSelect: (m: Message) => void;
  onInfo: (m: Message) => void;
};

type Props = BubbleHandlers & {
  m: Message;
  conv: Conversation;
  mine: boolean;
  groupedPrev: boolean;
  groupedNext: boolean;
  highlight: boolean;
  searchTerm: string;
  selecting: boolean;
  selected: boolean;
};

/** Re-render every second (used for the disappearing-message countdown). */
function useTick(enabled: boolean) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const t = setInterval(() => set((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [enabled]);
}

/** Message text with formatting (*bold* _italic_ ~strike~ ||spoiler|| `mono`), @mentions, links and search highlight. */
function RichText({
  text,
  term,
  names,
  meId,
}: {
  text: string;
  term: string;
  names: Record<number, string>;
  meId: number;
}) {
  const [revealed, setRevealed] = useState<Set<number>>(new Set());
  const highlight = (s: string) => {
    if (!term) return s;
    const i = s.toLowerCase().indexOf(term.toLowerCase());
    if (i < 0) return s;
    return (
      <>
        {s.slice(0, i)}
        <mark>{s.slice(i, i + term.length)}</mark>
        {s.slice(i + term.length)}
      </>
    );
  };
  return (
    <>
      {parseRich(text).map((seg, i) => {
        let node: React.ReactNode;
        if (seg.kind === "mention") {
          node = (
            <span className={`mention ${seg.userId === meId ? "me" : ""}`}>@{names[seg.userId] ?? "Unknown"}</span>
          );
        } else if (seg.kind === "link") {
          node = (
            <a href={seg.url} target="_blank" rel="noreferrer noopener" className="msg-link">
              {seg.url}
            </a>
          );
        } else node = highlight(seg.text);
        const st = seg.styles;
        if (st.includes("mono")) node = <code>{node}</code>;
        if (st.includes("bold")) node = <strong>{node}</strong>;
        if (st.includes("italic")) node = <em>{node}</em>;
        if (st.includes("strike")) node = <s>{node}</s>;
        if (st.includes("spoiler")) {
          const open = revealed.has(i);
          node = (
            <span
              className={`spoiler ${open ? "open" : ""}`}
              role={open ? undefined : "button"}
              aria-label={open ? undefined : "Spoiler, click to reveal"}
              onClick={(e) => {
                if (open) return;
                e.stopPropagation();
                setRevealed((r) => new Set(r).add(i));
              }}
            >
              {node}
            </span>
          );
        }
        return <Fragment key={i}>{node}</Fragment>;
      })}
    </>
  );
}

/** Voice message player: play/pause, waveform-style progress you can click to seek, time left, 1×/1.5×/2×. */
function VoicePlayer({ url, seed, mine }: { url: string; seed: number; mine: boolean }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState(1);
  // A stable pseudo-waveform per message (real audio analysis isn't needed to show progress).
  const bars = useMemo(() => {
    let x = Math.abs(seed) + 7;
    return Array.from({ length: 36 }, () => ((x = (x * 9301 + 49297) % 233280), 0.25 + (x / 233280) * 0.75));
  }, [seed]);
  const progress = duration ? time / duration : 0;
  const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  return (
    <div className={`voice ${mine ? "out" : ""}`}>
      <audio
        ref={ref}
        src={url}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          // MediaRecorder files often report Infinity until played once.
          if (Number.isFinite(d)) setDuration(d);
        }}
        onDurationChange={(e) => Number.isFinite(e.currentTarget.duration) && setDuration(e.currentTarget.duration)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => (setPlaying(false), setTime(0))}
      />
      <button
        className="voice-play"
        aria-label={playing ? "Pause voice message" : "Play voice message"}
        onClick={() => (playing ? ref.current?.pause() : ref.current?.play())}
      >
        {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
      </button>
      <div
        className="voice-wave"
        role="slider"
        aria-label="Seek"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(time)}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          if (ref.current && duration) ref.current.currentTime = ((e.clientX - r.left) / r.width) * duration;
        }}
      >
        {bars.map((h, i) => (
          <span key={i} className={i / bars.length < progress ? "on" : ""} style={{ height: `${h * 100}%` }} />
        ))}
      </div>
      <span className="voice-time">{fmt(playing || time ? time : duration)}</span>
      <button
        className="voice-rate"
        aria-label="Playback speed"
        onClick={() => {
          const next = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1;
          setRate(next);
          if (ref.current) ref.current.playbackRate = next;
        }}
      >
        {rate}×
      </button>
    </div>
  );
}

function LinkPreviewCard({ lp }: { lp: NonNullable<Message["link_preview"]> }) {
  let domain = "";
  try {
    domain = new URL(lp.url).hostname.replace(/^www\./, "");
  } catch {}
  return (
    <a className="link-preview" href={lp.url} target="_blank" rel="noreferrer noopener">
      {lp.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={lp.image}
          alt=""
          referrerPolicy="no-referrer"
          onError={(e) => (e.currentTarget.style.display = "none")}
        />
      )}
      <span className="lp-text">
        <span className="lp-title">{lp.title}</span>
        {lp.description && <span className="lp-desc">{lp.description}</span>}
        <span className="lp-domain">{domain}</span>
      </span>
    </a>
  );
}

type AnyAttachment = Attachment | { url: string; file_name: string; mime_type: string; size?: number; local: true };

/** Data usage > Media auto-download: which kinds load by themselves for messages from others. */
function autoDownloads(a: AnyAttachment, extra: Record<string, unknown>): boolean {
  if ("local" in a || isVoice(a)) return true; // voice messages are always downloaded
  if (a.mime_type.startsWith("image/")) return extra.dlPhotos !== false;
  if (a.mime_type.startsWith("video/")) return extra.dlVideos !== false;
  if (a.mime_type.startsWith("audio/")) return extra.dlAudio !== false;
  return true;
}

function AttachmentView({
  a,
  onOpenImage,
  mine,
  seed,
}: {
  a: AnyAttachment;
  onOpenImage: Props["onOpenImage"];
  mine: boolean;
  seed: number;
}) {
  const { state } = useApp();
  const [loaded, setLoaded] = useState(mine || autoDownloads(a, state.settings.extra));
  const url = "local" in a ? a.url : fileUrl(a.url);
  const isMedia = a.mime_type.startsWith("image/") || a.mime_type.startsWith("video/");
  if (isMedia && !loaded) {
    return (
      <button className="media media-pending" onClick={() => setLoaded(true)} aria-label={`Download ${a.file_name}`}>
        <span className="dl-circle">
          <ArrowDown size={20} />
        </span>
        <span className="dl-size">{"size" in a && a.size ? fileSize(a.size) : ""}</span>
      </button>
    );
  }
  if (a.mime_type.startsWith("image/")) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="media" src={url} alt={a.file_name} onClick={() => onOpenImage(url, a.file_name)} />;
  }
  if (a.mime_type.startsWith("video/"))
    return <video className="media" src={url} controls style={{ cursor: "default" }} />;
  if (isVoice(a)) return <VoicePlayer url={url} seed={seed} mine={mine} />;
  if (a.mime_type.startsWith("audio/")) return <audio className="audio-file" src={url} controls />;
  const ext = (a.file_name.split(".").pop() ?? "").slice(0, 4).toUpperCase();
  return (
    <a className="file-card" href={url} target="_blank" rel="noreferrer" download={a.file_name}>
      <span className="file-icon">{ext}</span>
      <span style={{ minWidth: 0 }}>
        <div className="fname">{a.file_name}</div>
        <div className="fsize">{a.size ? fileSize(a.size) : "Uploading…"}</div>
      </span>
    </a>
  );
}

function MessageBubble(p: Props) {
  const { m, conv, mine, groupedPrev, groupedNext, highlight, searchTerm, selecting, selected } = p;
  const { state, actions } = useApp();
  const me = state.me!;
  const more = useAnchor();
  const react = useAnchor();
  const [picker, setPicker] = useState<DOMRect | null>(null);
  const [reactorsOpen, setReactorsOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  useTick(!!m.expires_at);

  const isGroup = conv.type === "group";
  const pending = m.id < 0;
  const names = useMemo(() => ({ ...memberNames(conv), [me.id]: me.display_name }), [conv, me]);
  const media: AnyAttachment[] = m.attachments.length
    ? m.attachments
    : (m.localPreviews ?? []).map((x) => ({ url: x.url, file_name: x.name, mime_type: x.type, local: true as const }));
  const images = media.filter((a) => a.mime_type.startsWith("image/"));
  const files = media.filter((a) => !a.mime_type.startsWith("image/"));
  const jumbo = !m.deleted && !media.length && !m.reply_to && isJumbo(m.body);
  const canEdit =
    mine && !pending && !m.deleted && !!m.body && Date.now() - parse(m.created_at).getTime() < 24 * 3600 * 1000;

  // Group identical reactions: ❤️ 2
  const pills = Object.entries(
    m.reactions.reduce<Record<string, number[]>>((acc, r) => ((acc[r.emoji] ??= []).push(r.user_id), acc), {}),
  );
  const myReaction = m.reactions.find((r) => r.user_id === me.id)?.emoji;

  let timer: React.ReactNode = null;
  if (m.expires_at) {
    const left = parse(m.expires_at).getTime() - Date.now();
    const total = Math.max(1, (parse(m.expires_at).getTime() - parse(m.created_at).getTime()) / 1000);
    timer = (
      <span title={`Disappears in ${shortCountdown(left)}`} style={{ display: "inline-flex" }}>
        <TimerIcon fraction={left / (total * 1000)} />
      </span>
    );
  }

  const meta = (block = false) => (
    <span className={`meta ${block ? "block" : ""}`}>
      {m.pinned_at && <Pin size={11} aria-label="Pinned" />}
      {m.edited_at && <span title={`Edited ${parse(m.edited_at).toLocaleString()}`}>Edited</span>}
      <time dateTime={m.created_at} title={parse(m.created_at).toLocaleString()}>
        {bubbleTime(m.created_at)}
      </time>
      {timer}
      {mine && <StatusIcon status={m.status} size={12} />}
    </span>
  );

  const senderName =
    isGroup && !mine && !groupedPrev && m.sender ? (
      <div className="sender-name" style={{ color: `var(--sender-${m.sender.avatar_color}, var(--text))` }}>
        {m.sender.display_name}
      </div>
    ) : null;

  const reactWith = (emoji: string) => {
    react.close();
    setPicker(null);
    actions.react(m, emoji).catch((e) => actions.toast(e.message));
  };

  const bubbleClass = [
    "bubble",
    m.deleted && "deleted",
    m.status === "failed" && "failed",
    jumbo && "jumbo",
    !m.deleted && m.sticker && "sticker-bubble",
    !m.deleted && m.gif && !m.body && "gif-bubble",
    !m.deleted && m.poll && "poll-bubble",
    !m.deleted &&
      !m.view_once &&
      media.length > 0 &&
      (m.body || m.reply_to || senderName || m.forwarded ? "has-media" : "media-only"),
  ]
    .filter(Boolean)
    .join(" ");

  const run = (fn: () => unknown) => () => {
    more.close();
    Promise.resolve(fn()).catch((e) => actions.toast((e as Error).message));
  };

  return (
    <div
      className={`msg-row ${mine ? "out" : "in"} ${groupedPrev ? "grouped-prev" : "first"} ${groupedNext ? "grouped-next" : ""} ${
        highlight ? "highlight" : ""
      } ${pills.length ? "has-reactions" : ""} ${selecting ? "selecting" : ""}`}
      data-message-id={m.id}
      onClick={selecting && !pending && !m.deleted ? () => p.onSelect(m) : undefined}
    >
      {selecting && (
        <span className={`check-circle select-box ${selected ? "on" : ""}`} style={{ order: mine ? 1 : -1 }}>
          {selected && <CircleCheck size={14} />}
        </span>
      )}
      {isGroup && !mine && (
        <div className="avatar-slot">
          {!groupedNext && m.sender && (
            <Avatar name={m.sender.display_name} color={m.sender.avatar_color} url={m.sender.avatar_url} size={28} />
          )}
        </div>
      )}

      <div className="msg-col">
        <div
          className={bubbleClass}
          onDoubleClick={() => !m.deleted && !pending && !selecting && p.onReply(m)}
          onContextMenu={(e) => {
            // Right-click opens the same menu as "More actions", like Signal Desktop.
            if (m.deleted || pending || selecting) return;
            e.preventDefault();
            more.openAt(new DOMRect(e.clientX, e.clientY, 0, 0));
          }}
        >
          {m.deleted ? (
            <>
              <span className="text">{mine ? "You deleted this message." : "This message was deleted."}</span> {meta()}
            </>
          ) : (
            <>
              {senderName}
              {m.forwarded && (
                <div className="fwd">
                  <Forward size={12} /> Forwarded
                </div>
              )}
              {m.reply_to && (
                <button className="quote" onClick={() => p.onJump(m.reply_to!.id)}>
                  <div className="q-name">{m.reply_to.sender_id === me.id ? "You" : m.reply_to.sender_name}</div>
                  <div className="q-body">
                    {m.reply_to.deleted
                      ? "Original message not found"
                      : plainText(m.reply_to.body, names) ||
                        (m.reply_to.attachment ? attachmentLabel(m.reply_to.attachment) : "")}
                  </div>
                </button>
              )}
              {m.view_once ? (
                <ViewOnceBubble m={m} mine={mine} onShow={p.onOpenImage} />
              ) : images.length > 1 ? (
                <div className="media-grid">
                  {images.map((a, i) => (
                    <AttachmentView key={i} a={a} onOpenImage={p.onOpenImage} mine={mine} seed={m.id} />
                  ))}
                </div>
              ) : (
                images.map((a, i) => (
                  <AttachmentView key={i} a={a} onOpenImage={p.onOpenImage} mine={mine} seed={m.id} />
                ))
              )}
              {files.map((a, i) => (
                <AttachmentView key={`f${i}`} a={a} onOpenImage={p.onOpenImage} mine={mine} seed={m.id} />
              ))}
              {m.story_reply && (
                <div className="story-quote">
                  <span className="grow">
                    <span className="sq-title">
                      {mine
                        ? "You replied to a story"
                        : `Replied to ${m.story_reply.author_id === me.id ? "your" : "their"} story`}
                    </span>
                    {m.story_reply.expired ? (
                      <span className="sq-text muted">This story is no longer available</span>
                    ) : (
                      m.story_reply.kind === "text" && <span className="sq-text">{m.story_reply.text}</span>
                    )}
                  </span>
                  {!m.story_reply.expired && (
                    <StoryThumb
                      story={{
                        kind: m.story_reply.kind ?? "text",
                        text: m.story_reply.text ?? "",
                        background: m.story_reply.background ?? "blue",
                        attachment: m.story_reply.attachment ?? null,
                      }}
                      size={30}
                    />
                  )}
                </div>
              )}
              {m.link_preview && <LinkPreviewCard lp={m.link_preview} />}
              {m.sticker && <StickerView id={m.sticker} />}
              {m.gif && <GifView gif={m.gif} />}
              {m.shared_contact && <ContactCard user={m.shared_contact} />}
              {m.poll && <PollCard m={m} conv={conv} mine={mine} />}
              {m.body && !m.poll && (
                <span className="text">
                  <RichText text={m.body} term={searchTerm} names={names} meId={me.id} />
                </span>
              )}
              {(media.length && !m.body) || jumbo ? meta(true) : meta()}
            </>
          )}
        </div>

        {m.status === "failed" && (
          <button className="retry-link" onClick={() => actions.retryMessage(m)}>
            Send failed. Click to retry.
          </button>
        )}

        {pills.length > 0 && (
          <div className="reactions">
            {pills.slice(0, 3).map(([emoji, users]) => (
              <button
                key={emoji}
                className={`reaction-pill ${users.includes(me.id) ? "mine" : ""}`}
                onClick={() => setReactorsOpen(true)}
                aria-label={`${emoji} reaction, ${users.length}`}
              >
                {emoji}
                {users.length > 1 && <span className="count">{users.length}</span>}
              </button>
            ))}
            {pills.length > 3 && (
              <button className="reaction-pill" onClick={() => setReactorsOpen(true)}>
                <span className="count">+{pills.length - 3}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {!m.deleted && !pending && !selecting && (
        <div className={`msg-actions ${more.rect || react.rect ? "open" : ""}`}>
          <button className="icon-btn" aria-label="React" title="React" onClick={react.open}>
            <ReactIcon />
          </button>
          <button className="icon-btn" aria-label="Reply" title="Reply" onClick={() => p.onReply(m)}>
            <Reply size={18} />
          </button>
          <button className="icon-btn" aria-label="More actions" title="More actions" onClick={more.open}>
            <MoreHorizontal size={18} />
          </button>
        </div>
      )}

      {react.rect && (
        <Popover anchor={react.rect} onClose={react.close} align="center" placement="above" className="reaction-bar">
          {QUICK_REACTIONS.map((e) => (
            <button
              key={e}
              className={`e ${myReaction === e ? "mine" : ""}`}
              onClick={() => reactWith(e)}
              aria-label={`React with ${e}`}
            >
              {e}
            </button>
          ))}
          <button
            className="more"
            onClick={() => {
              setPicker(react.rect);
              react.close();
            }}
            aria-label="More reactions"
          >
            <MoreHorizontal size={18} />
          </button>
        </Popover>
      )}
      {picker && <EmojiPicker anchor={picker} onPick={reactWith} onClose={() => setPicker(null)} />}

      {more.rect && (
        <Popover anchor={more.rect} onClose={more.close} align={mine ? "end" : "start"}>
          <MenuItem icon={<Forward size={18} />} onClick={run(() => p.onForward(m))}>
            Forward
          </MenuItem>
          {canEdit && (
            <MenuItem icon={<Pencil size={18} />} onClick={run(() => p.onEdit(m))}>
              Edit
            </MenuItem>
          )}
          <MenuItem icon={<CircleCheck size={18} />} onClick={run(() => p.onSelect(m))}>
            Select
          </MenuItem>
          {m.body && (
            <MenuItem
              icon={<Copy size={18} />}
              onClick={run(() => {
                navigator.clipboard?.writeText(plainText(m.body, names, true));
                actions.toast("Copied text");
              })}
            >
              Copy text
            </MenuItem>
          )}
          <MenuItem
            icon={m.pinned_at ? <PinOff size={18} /> : <Pin size={18} />}
            onClick={run(() => actions.pinMessage(m, !m.pinned_at))}
          >
            {m.pinned_at ? "Unpin" : "Pin"}
          </MenuItem>
          <MenuItem icon={<Info size={18} />} onClick={run(() => p.onInfo(m))}>
            Info
          </MenuItem>
          <MenuSeparator />
          <MenuItem icon={<Trash2 size={18} />} onClick={run(() => setConfirmDelete(true))}>
            Delete
          </MenuItem>
        </Popover>
      )}

      {confirmDelete && (
        <Dialog
          title="Delete message?"
          onClose={() => setConfirmDelete(false)}
          buttons={[
            {
              label: "Delete for me",
              kind: "danger",
              onClick: () => actions.deleteMessage(m, "me").catch((e) => actions.toast(e.message)),
            },
            ...(mine
              ? [
                  {
                    label: "Delete for everyone",
                    kind: "danger" as const,
                    onClick: () => actions.deleteMessage(m, "everyone").catch((e) => actions.toast(e.message)),
                  },
                ]
              : []),
          ]}
        />
      )}
      {reactorsOpen && (
        <Modal title="Reactions" onClose={() => setReactorsOpen(false)} width={360}>
          {m.reactions.map((r) => {
            const u = r.user_id === me.id ? me : conv.members.find((x) => x.id === r.user_id);
            return (
              <div key={r.user_id} className="list-row">
                <Avatar name={u?.display_name ?? "?"} color={u?.avatar_color} url={u?.avatar_url} size={36} />
                <span className="grow">{r.user_id === me.id ? "You" : u?.display_name}</span>
                <span style={{ fontSize: 22 }}>{r.emoji}</span>
                {r.user_id === me.id && (
                  <button
                    className="btn small"
                    onClick={() => {
                      reactWith(r.emoji);
                      setReactorsOpen(false);
                    }}
                  >
                    Remove
                  </button>
                )}
              </div>
            );
          })}
        </Modal>
      )}
    </div>
  );
}

export default memo(MessageBubble);
