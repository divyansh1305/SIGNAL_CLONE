"use client";
/**
 * Message types beyond plain text, each with its full flow:
 *  - Polls: create (question, 2–10 options, allow multiple), vote / change vote, live results, end poll.
 *  - Contact cards: pick a contact from the + menu; the card opens a chat with that person.
 *  - Stickers: the app's own sticker pack (original artwork in /public/stickers).
 *  - View-once media: shown as "Photo" until opened once, then "Viewed".
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Angry,
  Check,
  ChevronRight,
  Clock,
  Eye,
  Frown,
  Heart,
  Laugh,
  PartyPopper,
  Plus,
  Search,
  Star,
  ThumbsUp,
  Trash2,
  TrendingUp,
  Vote,
} from "@/components/iconset";
import { api, fileUrl } from "@/lib/api";
import type { Contact, Conversation, GifResult, Message, User } from "@/lib/types";
import { useApp } from "@/store/AppStore";
import Avatar from "../Avatar";
import { Modal } from "../ui";

// ------------------------------------------------------------------ Polls

export function CreatePollModal({ conv, onClose }: { conv: Conversation; onClose: () => void }) {
  const { actions } = useApp();
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [multiple, setMultiple] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const filled = options.map((o) => o.trim()).filter(Boolean);
  const dup = new Set(filled.map((o) => o.toLowerCase())).size !== filled.length;
  const ok = question.trim() && filled.length >= 2 && !dup;

  function setOption(i: number, v: string) {
    setOptions((all) => {
      const next = all.map((o, k) => (k === i ? v : o));
      // Like Signal: a new empty row appears once the last one is used (max 10).
      if (i === next.length - 1 && v.trim() && next.length < 10) next.push("");
      return next;
    });
  }

  async function send() {
    if (!ok) return;
    setBusy(true);
    try {
      await actions.createPoll(conv.id, question.trim(), filled, multiple);
      onClose();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Poll"
      onClose={onClose}
      width={440}
      footer={
        <button className="btn primary" disabled={!ok || busy} onClick={send}>
          Send
        </button>
      }
    >
      <div className="poll-form">
        <label className="field-label" htmlFor="poll-q">
          Question
        </label>
        <input
          id="poll-q"
          className="text-input"
          placeholder="Ask a question"
          value={question}
          maxLength={200}
          autoFocus
          onChange={(e) => setQuestion(e.target.value)}
        />
        <div className="field-label">Options</div>
        {options.map((o, i) => (
          <div key={i} className="poll-option-input">
            <input
              className="text-input"
              placeholder={`Option ${i + 1}`}
              value={o}
              maxLength={100}
              onChange={(e) => setOption(i, e.target.value)}
              aria-label={`Option ${i + 1}`}
            />
            {options.length > 2 && (
              <button
                className="icon-btn"
                aria-label={`Remove option ${i + 1}`}
                onClick={() => setOptions((all) => all.filter((_, k) => k !== i))}
              >
                <Trash2 size={16} />
              </button>
            )}
          </div>
        ))}
        {options.length < 10 && options.every((o) => o.trim()) && (
          <button className="btn small" onClick={() => setOptions((a) => [...a, ""])}>
            <Plus size={14} /> Add option
          </button>
        )}
        {dup && <div className="field-error">Options must be different</div>}
        <label className="row-switch">
          <span>Allow multiple votes</span>
          <input type="checkbox" checked={multiple} onChange={(e) => setMultiple(e.target.checked)} />
        </label>
        {err && <div className="field-error">{err}</div>}
      </div>
    </Modal>
  );
}

export function PollCard({ m, conv, mine }: { m: Message; conv: Conversation; mine: boolean }) {
  const { state, actions } = useApp();
  const poll = m.poll!;
  const [votersFor, setVotersFor] = useState<number | null>(null);
  const names = useMemo(() => {
    const n: Record<number, string> = {};
    for (const mem of conv.members) n[mem.id] = mem.display_name;
    if (conv.other_user) n[conv.other_user.id] = conv.other_user.display_name;
    if (state.me) n[state.me.id] = "You";
    return n;
  }, [conv, state.me]);
  const voted = poll.options.some((o) => o.mine);
  const max = Math.max(1, ...poll.options.map((o) => o.votes));

  function toggle(id: number) {
    if (poll.ended || m.id < 0) return;
    const current = poll.options.filter((o) => o.mine).map((o) => o.id);
    let next: number[];
    if (poll.allow_multiple) next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
    else next = current.includes(id) ? [] : [id];
    actions.vote(m, next);
  }

  return (
    <div className="poll-card">
      <div className="poll-head">
        <Vote size={14} /> {poll.ended ? "Poll ended" : poll.allow_multiple ? "Poll · Select one or more" : "Poll"}
      </div>
      <div className="poll-question">{poll.question}</div>
      <div className="poll-options" role={poll.allow_multiple ? "group" : "radiogroup"} aria-label={poll.question}>
        {poll.options.map((o) => (
          <div key={o.id} className={`poll-opt ${o.mine ? "mine" : ""}`}>
            <button
              className="poll-opt-main"
              role={poll.allow_multiple ? "checkbox" : "radio"}
              aria-checked={o.mine}
              disabled={poll.ended}
              onClick={() => toggle(o.id)}
            >
              <span className={`poll-check ${poll.allow_multiple ? "square" : ""}`}>
                {o.mine && <Check size={12} strokeWidth={3} />}
              </span>
              <span className="poll-text">{o.text}</span>
              {(voted || poll.ended || mine) && (
                <span
                  className="poll-count"
                  role="button"
                  tabIndex={0}
                  title="See who voted"
                  onClick={(e) => (e.stopPropagation(), setVotersFor(o.id))}
                >
                  {o.votes}
                </span>
              )}
            </button>
            {(voted || poll.ended || mine) && (
              <span className="poll-bar">
                <span style={{ width: `${(o.votes / max) * 100}%` }} />
              </span>
            )}
          </div>
        ))}
      </div>
      <div className="poll-foot">
        <button className="link-btn" onClick={() => setVotersFor(-1)}>
          {poll.total_voters === 0 ? "No votes" : `${poll.total_voters} ${poll.total_voters === 1 ? "vote" : "votes"}`}
        </button>
        {mine && !poll.ended && (
          <button className="link-btn" onClick={() => actions.endPoll(m)}>
            End poll
          </button>
        )}
      </div>
      {votersFor !== null && (
        <Modal title="Poll results" onClose={() => setVotersFor(null)} width={380}>
          <div className="poll-results">
            <div className="poll-question">{poll.question}</div>
            {poll.options
              .filter((o) => votersFor === -1 || o.id === votersFor)
              .map((o) => (
                <div key={o.id} className="poll-result-group">
                  <div className="label">
                    {o.text} <span className="muted">· {o.votes}</span>
                  </div>
                  {o.voter_ids.length === 0 ? (
                    <div className="muted small">No votes yet</div>
                  ) : (
                    o.voter_ids.map((id) => (
                      <div key={id} className="voter">
                        {names[id] ?? "Unknown"}
                      </div>
                    ))
                  )}
                </div>
              ))}
          </div>
        </Modal>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Contact cards

export function ContactPickerModal({ onPick, onClose }: { onPick: (u: User) => void; onClose: () => void }) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [q, setQ] = useState("");
  useEffect(() => {
    api
      .contacts()
      .then(setContacts)
      .catch(() => {});
  }, []);
  const shown = contacts.filter((c) => (c.nickname ?? c.user.display_name).toLowerCase().includes(q.toLowerCase()));
  return (
    <Modal title="Share contact" onClose={onClose} width={400} bodyClass="picker-body">
      <div className="search modal-search">
        <Search size={16} className="lead" />
        <input
          placeholder="Search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
          aria-label="Search contacts"
        />
      </div>
      <div className="picker-list">
        {shown.length === 0 && <div className="empty-note">No contacts found</div>}
        {shown.map((c) => (
          <button key={c.id} className="list-row" onClick={() => onPick(c.user)}>
            <Avatar name={c.user.display_name} color={c.user.avatar_color} url={c.user.avatar_url} size={36} />
            <span className="grow">
              <div className="label">{c.nickname ?? c.user.display_name}</div>
              {c.user.phone && <div className="desc">{c.user.phone}</div>}
            </span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

export function ContactCard({ user }: { user: User }) {
  const { state, actions } = useApp();
  const isMe = user.id === state.me?.id;
  return (
    <div className="contact-card">
      <div className="contact-card-top">
        <Avatar name={user.display_name} color={user.avatar_color} url={user.avatar_url} size={40} />
        <div className="grow">
          <div className="label">{user.display_name}</div>
          {user.phone && <div className="desc">{user.phone}</div>}
        </div>
        <ChevronRight size={16} className="muted" />
      </div>
      {!isMe && !user.deleted && (
        <button
          className="contact-card-btn"
          onClick={() => {
            actions.set({ view: "chats" });
            actions.startDirect(user.id);
          }}
        >
          Message
        </button>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Stickers

type StickerMeta = { id: string; name: string };
let packCache: StickerMeta[] | null = null;

export function StickerPicker({ onPick }: { onPick: (id: string) => void }) {
  const [stickers, setStickers] = useState<StickerMeta[]>(packCache ?? []);
  const [recent, setRecent] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!packCache) {
      fetch("/stickers/packs.json")
        .then((r) => r.json())
        .then((s: StickerMeta[]) => setStickers((packCache = s)))
        .catch(() => {});
    }
    try {
      setRecent(JSON.parse(localStorage.getItem("recent-stickers") ?? "[]"));
    } catch {}
  }, []);
  function pick(id: string) {
    const next = [id, ...recent.filter((r) => r !== id)].slice(0, 8);
    try {
      localStorage.setItem("recent-stickers", JSON.stringify(next));
    } catch {}
    onPick(id);
  }
  const grid = (ids: StickerMeta[]) => (
    <div className="sticker-grid">
      {ids.map((s) => (
        <button
          key={s.id}
          className="sticker-btn"
          onClick={() => pick(s.id)}
          aria-label={`Sticker ${s.name}`}
          title={s.name}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/stickers/${s.id}.svg`} alt="" />
        </button>
      ))}
    </div>
  );
  const recentMeta = recent.map((id) => stickers.find((s) => s.id === id)).filter(Boolean) as StickerMeta[];
  const t = q.trim().toLowerCase();
  const found = t ? stickers.filter((s) => s.name.toLowerCase().includes(t)) : null;
  const jump = (id: string) =>
    listRef.current?.querySelector(`[data-pack="${id}"]`)?.scrollIntoView({ block: "start" });
  return (
    <div className="sticker-panel">
      <div className="search">
        <Search size={16} className="lead" />
        <input
          placeholder="Search stickers"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search stickers"
        />
      </div>
      <div className="sticker-picker" ref={listRef}>
        {found ? (
          found.length ? (
            grid(found)
          ) : (
            <div className="empty-note">No stickers found</div>
          )
        ) : (
          <>
            {recentMeta.length > 0 && (
              <>
                <div className="sticker-section" data-pack="recents">
                  Recents
                </div>
                {grid(recentMeta)}
              </>
            )}
            <div className="sticker-section" data-pack="blip">
              Blip
            </div>
            {grid(stickers)}
          </>
        )}
      </div>
      {/* Pack bar, as in Signal: Recents (star) then one button per installed pack. */}
      <div className="emoji-cats sticker-packs">
        <button
          onClick={() => (setQ(""), jump("recents"))}
          aria-label="Recent stickers"
          title="Recents"
          disabled={!recentMeta.length}
        >
          <Star size={18} />
        </button>
        <button className="on" onClick={() => (setQ(""), jump("blip"))} aria-label="Blip sticker pack" title="Blip">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/stickers/blip/01.svg" alt="" />
        </button>
      </div>
    </div>
  );
}

/** GIF categories along the bottom of the GIFs tab, as in Signal Desktop. */
const GIF_CATEGORIES = [
  { label: "Recents", icon: Clock, query: null },
  { label: "Trending", icon: TrendingUp, query: "" },
  { label: "Celebrate", icon: PartyPopper, query: "celebrate" },
  { label: "Love", icon: Heart, query: "love" },
  { label: "Thumbs up", icon: ThumbsUp, query: "thumbs up" },
  { label: "Surprised", icon: Eye, query: "surprised" },
  { label: "Excited", icon: Laugh, query: "excited" },
  { label: "Sad", icon: Frown, query: "sad" },
  { label: "Angry", icon: Angry, query: "angry" },
] as const;

function loadRecentGifs(): GifResult[] {
  try {
    return JSON.parse(localStorage.getItem("recent-gifs") || "[]");
  } catch {
    return [];
  }
}

/** GIFs tab: search, two-column grid, "Powered by GIPHY", category bar (through our server, which holds the key). */
export function GifPicker({ onPick }: { onPick: (g: GifResult) => void }) {
  const [recent] = useState<GifResult[]>(loadRecentGifs);
  const [cat, setCat] = useState(recent.length ? 0 : 1);
  const [q, setQ] = useState("");
  const [items, setItems] = useState<GifResult[]>([]);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [error, setError] = useState("");
  const query = q.trim() || GIF_CATEGORIES[cat].query;
  useEffect(() => {
    if (query === null) {
      setItems(recent);
      setState("ok");
      return;
    }
    let cancelled = false;
    setState("loading");
    const t = setTimeout(
      () =>
        api
          .gifs(query)
          .then((r) => !cancelled && (setItems(r), setState("ok")))
          .catch((e) => !cancelled && (setError((e as Error).message), setState("error"))),
      q ? 350 : 0,
    );
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query, q, recent]);
  function pick(g: GifResult) {
    const next = [g, ...recent.filter((r) => r.id !== g.id)].slice(0, 20);
    try {
      localStorage.setItem("recent-gifs", JSON.stringify(next));
    } catch {}
    onPick(g);
  }
  return (
    <div className="gif-picker">
      <div className="search">
        <Search size={16} className="lead" />
        <input
          autoFocus
          placeholder="Search GIFs"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search GIFs"
        />
      </div>
      <div className="gif-grid">
        {state === "loading" && <div className="empty-note">Loading…</div>}
        {state === "error" && <div className="empty-note">{error}</div>}
        {state === "ok" && items.length === 0 && (
          <div className="empty-note">{query === null ? "No recent GIFs" : "No GIFs found"}</div>
        )}
        {state === "ok" &&
          items.map((g) => (
            <button key={g.id} className="gif-btn" onClick={() => pick(g)} aria-label={g.title} title={g.title}>
              <video src={g.preview} autoPlay loop muted playsInline />
            </button>
          ))}
      </div>
      <div className="gif-attrib">
        Powered by <b>GIPHY</b>
      </div>
      <div className="emoji-cats">
        {GIF_CATEGORIES.map((c, i) => (
          <button
            key={c.label}
            className={!q && cat === i ? "on" : ""}
            onClick={() => (setQ(""), setCat(i))}
            aria-label={c.label}
            title={c.label}
          >
            <c.icon size={18} />
          </button>
        ))}
      </div>
    </div>
  );
}

/** Shown at Signal's media size: about 360 px wide, never taller than 480 px. */
export function GifView({ gif }: { gif: NonNullable<Message["gif"]> }) {
  const ratio = gif.height / gif.width;
  const w = Math.round(Math.min(360, 480 / ratio));
  const h = Math.round(ratio * w);
  const isVideo = /\.mp4(\?|$)/.test(gif.url);
  return isVideo ? (
    <video className="gif" src={gif.url} autoPlay loop muted playsInline width={w} height={h} aria-label="GIF" />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="gif" src={gif.url} width={w} height={h} alt="GIF" />
  );
}

/** "Add a message" step before a GIF is sent, like Signal: preview, optional caption, Cancel / Send. */
export function GifSendModal({
  gif,
  onSend,
  onClose,
}: {
  gif: GifResult;
  onSend: (caption: string) => void;
  onClose: () => void;
}) {
  const [caption, setCaption] = useState("");
  const send = () => onSend(caption.trim());
  return (
    <Modal
      title="Add a message"
      onClose={onClose}
      width={360}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={send}>
            Send
          </button>
        </>
      }
    >
      <div className="gif-send">
        <GifView gif={gif} />
        <textarea
          className="gif-caption"
          placeholder="Message"
          value={caption}
          maxLength={2000}
          rows={3}
          autoFocus
          onChange={(e) => setCaption(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
        />
      </div>
    </Modal>
  );
}

/** Stickers / GIFs tabs in one popover, like the composer's sticker button in Signal. */
export function StickerGifPicker({
  onSticker,
  onGif,
}: {
  onSticker: (id: string) => void;
  onGif: (g: GifResult) => void;
}) {
  const [tab, setTab] = useState<"stickers" | "gifs">("stickers");
  return (
    <div className="sg-picker">
      <div className="sg-tabs" role="tablist">
        <button
          role="tab"
          aria-selected={tab === "stickers"}
          className={tab === "stickers" ? "on" : ""}
          onClick={() => setTab("stickers")}
        >
          Stickers
        </button>
        <button
          role="tab"
          aria-selected={tab === "gifs"}
          className={tab === "gifs" ? "on" : ""}
          onClick={() => setTab("gifs")}
        >
          GIFs
        </button>
      </div>
      {tab === "stickers" ? <StickerPicker onPick={onSticker} /> : <GifPicker onPick={onGif} />}
    </div>
  );
}

export function StickerView({ id }: { id: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="sticker" src={`/stickers/${id}.svg`} alt="Sticker" draggable={false} />;
}

// ------------------------------------------------------------------ View-once

export function ViewOnceBubble({
  m,
  mine,
  onShow,
}: {
  m: Message;
  mine: boolean;
  onShow: (url: string, name: string) => void;
}) {
  const { actions } = useApp();
  const [busy, setBusy] = useState(false);
  const isVideo = (m.attachments[0]?.mime_type ?? m.localPreviews?.[0]?.type ?? "").startsWith("video/");
  const label = isVideo ? "Video" : "Photo";
  const opened = m.view_once?.opened;
  const canOpen = !mine && !opened && m.attachments.length > 0;
  return (
    <button
      className={`view-once ${canOpen ? "can-open" : ""}`}
      disabled={!canOpen || busy}
      onClick={async () => {
        setBusy(true);
        try {
          const atts = await actions.openViewOnce(m);
          const a = atts[0];
          if (a) onShow(fileUrl(a.url), a.file_name);
        } catch (e) {
          actions.toast((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <span className="vo-icon">{opened || mine ? <Eye size={16} /> : <span className="vo-ring">1</span>}</span>
      <span>{mine ? (opened ? "Viewed" : label) : opened ? "Viewed" : label}</span>
    </button>
  );
}
