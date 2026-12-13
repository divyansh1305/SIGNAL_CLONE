"use client";
// Message composer: ☺ emoji · "Message" box · 🎤/➤ · + attachments (Photos & videos, File, Poll, Contact).
// Handles drafts per chat, reply and edit modes, paste/drop files, typing events, Enter / ↑ / Esc,
// text formatting (popover + ⌘B/⌘I/⌘⇧X/⌘⇧B/⌘E), @mentions in groups, link previews,
// emoticon conversion and voice messages.
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  Bold,
  Code,
  Contact,
  EyeOff,
  File as FileIcon,
  Images,
  Italic,
  Mic,
  Plus,
  Camera,
  Sticker,
  Strikethrough,
  Trash2,
  Vote,
  X,
} from "@/components/iconset";
import { api } from "@/lib/api";
import {
  attachmentLabel,
  convertEmoticons,
  firstLink,
  memberNames,
  plainText,
  toggleStyle,
  type Style,
} from "@/lib/richtext";
import type { Conversation, Message, GifResult } from "@/lib/types";
import { useApp } from "@/store/AppStore";
import EmojiPicker from "./EmojiPicker";
import { MenuItem, Popover, useAnchor } from "../ui";
import { ContactPickerModal, CreatePollModal, GifSendModal, StickerGifPicker } from "./Extras";
import Avatar from "../Avatar";

/** Turn "@Diya" (as typed) into "@[7]" (as stored), for the mentions picked from the list. */
function encodeMentions(text: string, picked: Map<string, number>): string {
  const names = [...picked.keys()].sort((a, b) => b.length - a.length);
  return names.reduce((t, name) => t.split(`@${name}`).join(`@[${picked.get(name)}]`), text);
}

/** The reverse, used when editing a message: "@[7]" becomes "@Diya" and is remembered. */
function decodeMentions(body: string, names: Record<number, string>, picked: Map<string, number>): string {
  return body.replace(/@\[(\d+)\]/g, (_, id) => {
    const name = names[Number(id)] ?? "Unknown";
    picked.set(name, Number(id));
    return `@${name}`;
  });
}

function pickRecorderType(): string {
  for (const t of ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/webm"]) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t)) return t;
  }
  return "";
}

type Recording = { recorder: MediaRecorder; stream: MediaStream; chunks: Blob[]; started: number };
type Preview = NonNullable<Message["link_preview"]>;

const drafts = new Map<number, string>(); // kept while switching between chats

export type ComposerHandle = { addFiles: (files: File[]) => void; focus: () => void };

type Props = {
  conv: Conversation;
  replyTo: Message | null;
  editing: Message | null;
  onCancelReply: () => void;
  onCancelEdit: () => void;
  onEditLast: () => void;
};

const Composer = forwardRef<ComposerHandle, Props>(function Composer(
  { conv, replyTo, editing, onCancelReply, onCancelEdit, onEditLast },
  handle,
) {
  const { state, actions } = useApp();
  const [text, setText] = useState(drafts.get(conv.id) ?? "");
  const [files, setFiles] = useState<{ file: File; url: string }[]>([]);
  const [pendingGif, setPendingGif] = useState<GifResult | null>(null);
  const [focused, setFocused] = useState(false);
  const emoji = useAnchor();
  const plus = useAnchor();
  const sticker = useAnchor();
  const [dialog, setDialog] = useState<"poll" | "contact" | null>(null);
  // View-once: staged photos/videos can be sent so each recipient can open them once.
  const [viewOnce, setViewOnce] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const mediaRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const typingSent = useRef(0);
  const typingStop = useRef<ReturnType<typeof setTimeout>>(undefined);
  const extra = state.settings.extra;
  const me = state.me!;
  const names = useMemo(() => ({ ...memberNames(conv), [me.id]: me.display_name }), [conv, me]);

  // @mentions: names chosen from the list in this draft, and the open list (query + highlighted row).
  const picked = useRef(new Map<string, number>());
  const [mention, setMention] = useState<{ query: string; start: number; index: number } | null>(null);
  const candidates = useMemo(() => {
    if (!mention || conv.type !== "group") return [];
    const q = mention.query.toLowerCase();
    return conv.members
      .filter(
        (m) =>
          m.id !== me.id &&
          m.display_name
            .toLowerCase()
            .split(/\s+/)
            .some((w) => w.startsWith(q)),
      )
      .slice(0, 8);
  }, [mention, conv, me.id]);

  // Formatting popover: shown while some text is selected.
  const [selection, setSelection] = useState<[number, number]>([0, 0]);
  const hasSelection = focused && selection[1] > selection[0] && extra.formatting !== false;

  // Link preview for the first link typed (Chats > "Generate link previews").
  const [preview, setPreview] = useState<Preview | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const link = extra.linkPreviews === false || editing ? null : firstLink(text);
  useEffect(() => {
    if (!link || link === dismissed) return setPreview(null);
    if (preview?.url === link) return;
    let cancelled = false;
    const t = setTimeout(() => {
      api
        .linkPreview(link)
        .then(
          (p) => !cancelled && setPreview({ url: link, title: p.title, description: p.description, image: p.image }),
        )
        .catch(() => !cancelled && setPreview(null));
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [link, dismissed]);

  // Voice message recording.
  const [rec, setRec] = useState<Recording | null>(null);
  const [recTime, setRecTime] = useState(0);
  useEffect(() => {
    if (!rec) return;
    const t = setInterval(() => setRecTime(Math.floor((Date.now() - rec.started) / 1000)), 250);
    return () => clearInterval(t);
  }, [rec]);
  useEffect(() => () => rec?.stream.getTracks().forEach((t) => t.stop()), [rec]);

  async function startRecording() {
    if (extra.mic === false) {
      actions.toast("Microphone access is off. Turn it on in Settings > General.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = pickRecorderType();
      const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const r: Recording = { recorder, stream, chunks: [], started: Date.now() };
      recorder.ondataavailable = (e) => e.data.size && r.chunks.push(e.data);
      recorder.start(250);
      setRecTime(0);
      setRec(r);
    } catch {
      actions.toast("Signal Clone needs microphone access to record voice messages.");
    }
  }

  function stopRecording(send: boolean) {
    const r = rec;
    if (!r) return;
    setRec(null);
    r.recorder.onstop = () => {
      r.stream.getTracks().forEach((t) => t.stop());
      if (!send || Date.now() - r.started < 1000) {
        if (send) actions.toast("Hold on a little longer to record a voice message");
        return;
      }
      const type = r.recorder.mimeType || "audio/webm";
      const ext = type.includes("ogg") ? "ogg" : type.includes("mp4") ? "m4a" : "webm";
      const file = new File(r.chunks, `voice-message-${Date.now()}.${ext}`, { type: type.split(";")[0] });
      actions.sendMessage(conv.id, "", { replyTo, files: [file] });
      onCancelReply();
    };
    r.recorder.stop();
  }

  const addFiles = (list: File[]) =>
    setFiles((f) => [...f, ...list.slice(0, 10).map((file) => ({ file, url: URL.createObjectURL(file) }))]);
  useImperativeHandle(handle, () => ({ addFiles, focus: () => inputRef.current?.focus() }));

  useEffect(() => {
    setText(drafts.get(conv.id) ?? "");
    setFiles([]);
    setMention(null);
    setDismissed(null);
    picked.current = new Map();
    inputRef.current?.focus();
    return () => stopTyping();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conv.id]);

  useEffect(() => {
    if (editing) {
      setText(decodeMentions(editing.body, names, picked.current));
      inputRef.current?.focus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);
  useEffect(() => {
    if (replyTo) inputRef.current?.focus();
  }, [replyTo]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 180) + "px";
  }, [text]);

  function stopTyping() {
    clearTimeout(typingStop.current);
    if (typingSent.current) {
      actions.sendTyping(conv.id, false);
      typingSent.current = 0;
    }
  }

  /** Look for "@que" right before the caret to open the mention list. */
  function updateMention(v: string, caret: number) {
    if (conv.type !== "group") return setMention(null);
    const m = /(^|\s)@([^\s@]{0,30})$/.exec(v.slice(0, caret));
    setMention(m ? { query: m[2], start: caret - m[2].length - 1, index: 0 } : null);
  }

  function onChange(v: string, caret = v.length) {
    // Chats > "Convert typed emoticons to emoji", applied when a word is finished.
    if (extra.emoticons !== false && v.length > text.length && /\s$/.test(v.slice(0, caret))) {
      const head = convertEmoticons(v.slice(0, caret));
      if (head !== v.slice(0, caret)) {
        v = head + v.slice(caret);
        caret = head.length;
        requestAnimationFrame(() => inputRef.current?.setSelectionRange(caret, caret));
      }
    }
    updateMention(v, caret);
    setText(v);
    if (!editing) drafts.set(conv.id, v);
    if (!v) return stopTyping();
    // "typing" at most every 3 s; "stopped" after 3 s without keystrokes.
    if (Date.now() - typingSent.current > 3000) {
      actions.sendTyping(conv.id, true);
      typingSent.current = Date.now();
    }
    clearTimeout(typingStop.current);
    typingStop.current = setTimeout(stopTyping, 3000);
  }

  function pickMention(id: number) {
    if (!mention) return;
    const name = names[id];
    const caret = inputRef.current?.selectionStart ?? text.length;
    const insert = `@${name} `;
    const v = text.slice(0, mention.start) + insert + text.slice(caret);
    picked.current.set(name, id);
    setMention(null);
    onChange(v, mention.start + insert.length);
    const pos = mention.start + insert.length;
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(pos, pos);
    });
  }

  function applyStyle(style: Style) {
    const el = inputRef.current;
    if (!el) return;
    const r = toggleStyle(text, el.selectionStart, el.selectionEnd, style);
    onChange(r.value, r.end);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(r.start, r.end);
      setSelection([r.start, r.end]);
    });
  }

  async function submit() {
    const body = encodeMentions(text.trim(), picked.current);
    if (editing) {
      if (body && body !== editing.body)
        await actions.editMessage(editing, body).catch((e) => actions.toast(e.message));
      onCancelEdit();
      setText(drafts.get(conv.id) ?? "");
      return;
    }
    if (!body && !files.length) return;
    stopTyping();
    const toSend = files.map((f) => f.file);
    const lp = preview && body.includes(preview.url) ? preview : null;
    setText("");
    setFiles([]);
    setPreview(null);
    setMention(null);
    picked.current = new Map();
    drafts.delete(conv.id);
    onCancelReply();
    const once = viewOnce && toSend.length > 0 && toSend.every((f) => /^(image|video)\//.test(f.type));
    setViewOnce(false);
    await actions.sendMessage(conv.id, body, { replyTo, files: toSend, linkPreview: lp, viewOnce: once });
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Mention list navigation
    if (mention && candidates.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const d = e.key === "ArrowDown" ? 1 : -1;
        setMention({ ...mention, index: (mention.index + d + candidates.length) % candidates.length });
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        pickMention(candidates[mention.index].id);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setMention(null);
        return;
      }
    }
    // Formatting shortcuts (same keys as Signal Desktop)
    const mod = e.metaKey || e.ctrlKey;
    if (mod && extra.formatting !== false) {
      const k = e.key.toLowerCase();
      const style: Style | null =
        k === "b" && !e.shiftKey
          ? "bold"
          : k === "i"
            ? "italic"
            : k === "x" && e.shiftKey
              ? "strike"
              : k === "b" && e.shiftKey
                ? "spoiler"
                : k === "e"
                  ? "mono"
                  : null;
      if (style) {
        e.preventDefault();
        applyStyle(style);
        return;
      }
    }
    if (
      e.key === "Enter" &&
      !e.shiftKey &&
      (state.settings.enterToSend || e.metaKey || e.ctrlKey) &&
      !e.nativeEvent.isComposing
    ) {
      e.preventDefault();
      submit();
    } else if (e.key === "ArrowUp" && !text && !editing && !replyTo) {
      e.preventDefault();
      onEditLast();
    } else if (e.key === "Escape") {
      if (editing) {
        e.stopPropagation();
        onCancelEdit();
        setText(drafts.get(conv.id) ?? "");
      } else if (replyTo) {
        e.stopPropagation();
        onCancelReply();
      }
    }
  }

  function insertEmoji(em: string) {
    const el = inputRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    onChange(text.slice(0, start) + em + text.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + em.length, start + em.length);
    });
  }

  // Chats where you can't send show a notice instead of the composer.
  const myRole = conv.members.find((m) => m.id === me.id)?.role;
  if (conv.ended) return <div className="composer-blocked">This group has ended. You can no longer send messages.</div>;
  if (conv.type === "group" && !myRole)
    return (
      <div className="composer-blocked">You can’t send messages to this group because you’re no longer a member.</div>
    );
  if (conv.type === "group" && conv.permissions.send_messages === "admins" && myRole !== "admin")
    return <div className="composer-blocked">Only admins can send messages.</div>;
  if (conv.blocked)
    return (
      <div className="composer-blocked">
        <span>You blocked {conv.name}. You won’t receive their messages.</span>
        <button className="btn primary" onClick={() => actions.setBlocked(conv, false)}>
          Unblock
        </button>
      </div>
    );

  const canSend = !!text.trim() || files.length > 0;

  return (
    <div className="composer-wrap">
      {files.length > 0 && (
        <div className="composer-staged">
          {files.every((f) => /^(image|video)\//.test(f.file.type)) && (
            <button
              className={`view-once-toggle ${viewOnce ? "on" : ""}`}
              onClick={() => setViewOnce((v) => !v)}
              aria-pressed={viewOnce}
              title={viewOnce ? "View once: on" : "View once: off"}
              aria-label="View once"
            >
              1
            </button>
          )}
          {files.map((f, i) => (
            <div key={i} className="staged-item" title={f.file.name}>
              {f.file.type.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={f.url} alt={f.file.name} />
              ) : (
                <span>{f.file.name}</span>
              )}
              <button
                className="x"
                onClick={() => setFiles((all) => all.filter((_, k) => k !== i))}
                aria-label={`Remove ${f.file.name}`}
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="composer">
        {!rec && !editing && !text && (
          <button
            className="side-btn camera-btn mobile-only"
            onClick={() => cameraRef.current?.click()}
            aria-label="Take a photo"
          >
            <Camera size={22} />
          </button>
        )}
        <button className="side-btn emoji-btn" onClick={emoji.open} aria-label="Open emoji chooser" title="Emoji">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden
          >
            <circle cx="12" cy="12" r="9" />
            <path d="M8.5 14.2a4.5 4.5 0 0 0 7 0" strokeLinecap="round" />
            <circle cx="9" cy="10" r="1" fill="currentColor" stroke="none" />
            <circle cx="15" cy="10" r="1" fill="currentColor" stroke="none" />
          </svg>
        </button>
        <div className={`composer-box ${focused ? "focus" : ""}`}>
          {replyTo && (
            <div className="quote">
              <div className="q-name">{replyTo.sender?.id === me.id ? "You" : replyTo.sender?.display_name}</div>
              <div className="q-body">
                {plainText(replyTo.body, names) ||
                  (replyTo.attachments[0] ? attachmentLabel(replyTo.attachments[0]) : "")}
              </div>
              <button className="close" onClick={onCancelReply} aria-label="Cancel reply">
                <X size={14} />
              </button>
            </div>
          )}
          {editing && (
            <div className="edit-bar">
              <span>Edit message</span>
              <button
                className="icon-btn"
                style={{ width: 22, height: 22 }}
                onClick={() => {
                  onCancelEdit();
                  setText(drafts.get(conv.id) ?? "");
                }}
                aria-label="Cancel editing"
              >
                <X size={14} />
              </button>
            </div>
          )}
          {preview && (
            <div className="compose-preview">
              {preview.image && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview.image} alt="" referrerPolicy="no-referrer" />
              )}
              <span className="lp-text">
                <span className="lp-title">{preview.title}</span>
                {preview.description && <span className="lp-desc">{preview.description}</span>}
              </span>
              <button
                className="close"
                aria-label="Remove link preview"
                onClick={() => (setDismissed(preview.url), setPreview(null))}
              >
                <X size={14} />
              </button>
            </div>
          )}
          {hasSelection && (
            <div
              className="format-bar"
              role="toolbar"
              aria-label="Text formatting"
              onMouseDown={(e) => e.preventDefault()}
            >
              <button onClick={() => applyStyle("bold")} aria-label="Bold" title="Bold (⌘B)">
                <Bold size={16} />
              </button>
              <button onClick={() => applyStyle("italic")} aria-label="Italic" title="Italic (⌘I)">
                <Italic size={16} />
              </button>
              <button onClick={() => applyStyle("strike")} aria-label="Strikethrough" title="Strikethrough (⌘⇧X)">
                <Strikethrough size={16} />
              </button>
              <button onClick={() => applyStyle("mono")} aria-label="Monospace" title="Monospace (⌘E)">
                <Code size={16} />
              </button>
              <button onClick={() => applyStyle("spoiler")} aria-label="Spoiler" title="Spoiler (⌘⇧B)">
                <EyeOff size={16} />
              </button>
            </div>
          )}
          {mention && candidates.length > 0 && (
            <div className="mention-list" role="listbox" aria-label="Mention a member">
              {candidates.map((m, i) => (
                <button
                  key={m.id}
                  role="option"
                  aria-selected={i === mention.index}
                  className={i === mention.index ? "active" : ""}
                  onMouseDown={(e) => (e.preventDefault(), pickMention(m.id))}
                >
                  <Avatar name={m.display_name} color={m.avatar_color} url={m.avatar_url} size={28} />
                  <span>{m.display_name}</span>
                </button>
              ))}
            </div>
          )}
          {rec ? (
            <div className="recording" aria-live="polite">
              <span className="rec-dot" />
              <span className="rec-time">
                {Math.floor(recTime / 60)}:{String(recTime % 60).padStart(2, "0")}
              </span>
              <span className="grow muted">Recording voice message…</span>
            </div>
          ) : (
            <textarea
              ref={inputRef}
              rows={1}
              value={text}
              placeholder="Message"
              aria-label="Message"
              spellCheck={extra.spellcheck !== false}
              onChange={(e) => onChange(e.target.value, e.target.selectionStart)}
              onSelect={(e) => {
                const el = e.currentTarget;
                setSelection([el.selectionStart, el.selectionEnd]);
                if (el.selectionStart === el.selectionEnd) updateMention(el.value, el.selectionStart);
              }}
              onKeyDown={onKeyDown}
              onFocus={() => setFocused(true)}
              onBlur={() => {
                setFocused(false);
                setTimeout(() => setMention(null), 150);
                stopTyping();
              }}
              onPaste={(e) => {
                const pasted = Array.from(e.clipboardData.files);
                if (pasted.length) {
                  e.preventDefault();
                  addFiles(pasted);
                }
              }}
            />
          )}
          {!rec && !editing && !text && (
            // Signal Desktop has no sticker button in the message box (stickers live in the
            // emoji panel); the iPhone app does, so it shows on phones only.
            <button
              className="sticker-toggle mobile-only"
              onClick={sticker.open}
              aria-label="Open sticker chooser"
              title="Stickers"
            >
              <Sticker size={20} strokeWidth={1.7} />
            </button>
          )}
        </div>
        {rec ? (
          <>
            <button
              className="side-btn"
              onClick={() => stopRecording(false)}
              aria-label="Cancel recording"
              title="Cancel"
            >
              <Trash2 size={20} />
            </button>
            <button
              className="send-btn"
              onClick={() => stopRecording(true)}
              aria-label="Send voice message"
              title="Send"
            >
              <ArrowUp size={18} strokeWidth={2.2} />
            </button>
          </>
        ) : canSend || editing ? (
          <button className="send-btn" onClick={submit} aria-label={editing ? "Save" : "Send message"} title="Send">
            <ArrowUp size={18} strokeWidth={2.2} />
          </button>
        ) : (
          <button className="side-btn" onClick={startRecording} aria-label="Record voice message" title="Voice message">
            <Mic size={20} />
          </button>
        )}
        {!editing && !rec && (
          <button className="side-btn plus-btn" onClick={plus.open} aria-label="Add attachment or poll" title="Attach">
            <Plus size={22} />
          </button>
        )}
        <input
          ref={mediaRef}
          type="file"
          accept="image/*,video/*"
          multiple
          hidden
          onChange={(e) => (addFiles(Array.from(e.target.files ?? [])), (e.target.value = ""))}
        />
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => (addFiles(Array.from(e.target.files ?? [])), (e.target.value = ""))}
        />
        <input
          ref={fileRef}
          type="file"
          multiple
          hidden
          onChange={(e) => (addFiles(Array.from(e.target.files ?? [])), (e.target.value = ""))}
        />
      </div>
      {emoji.rect && (
        <EmojiPicker
          anchor={emoji.rect}
          onPick={insertEmoji}
          onSticker={(id) => {
            emoji.close();
            actions.sendMessage(conv.id, "", { replyTo, sticker: id });
            onCancelReply();
          }}
          onGif={(g) => {
            emoji.close();
            setPendingGif(g);
          }}
          onClose={emoji.close}
        />
      )}
      {dialog === "poll" && <CreatePollModal conv={conv} onClose={() => setDialog(null)} />}
      {dialog === "contact" && (
        <ContactPickerModal
          onClose={() => setDialog(null)}
          onPick={(u) => {
            setDialog(null);
            actions.sendMessage(conv.id, "", { replyTo, sharedContact: u });
            onCancelReply();
          }}
        />
      )}
      {sticker.rect && (
        <Popover anchor={sticker.rect} onClose={sticker.close} align="end" placement="above">
          <StickerGifPicker
            onSticker={(id) => {
              sticker.close();
              actions.sendMessage(conv.id, "", { replyTo, sticker: id });
              onCancelReply();
            }}
            onGif={(g) => {
              sticker.close();
              setPendingGif(g);
            }}
          />
        </Popover>
      )}
      {pendingGif && (
        <GifSendModal
          gif={pendingGif}
          onClose={() => setPendingGif(null)}
          onSend={(caption) => {
            const g = pendingGif;
            setPendingGif(null);
            actions.sendMessage(conv.id, caption, { replyTo, gif: { url: g.url, width: g.width, height: g.height } });
            onCancelReply();
          }}
        />
      )}
      {plus.rect && (
        <Popover anchor={plus.rect} onClose={plus.close} align="end" placement="above">
          <MenuItem icon={<Images size={18} />} onClick={() => (plus.close(), mediaRef.current?.click())}>
            Photos &amp; videos
          </MenuItem>
          <MenuItem icon={<FileIcon size={18} />} onClick={() => (plus.close(), fileRef.current?.click())}>
            File
          </MenuItem>
          <MenuItem icon={<Vote size={18} />} onClick={() => (plus.close(), setDialog("poll"))}>
            Poll
          </MenuItem>
          <MenuItem icon={<Contact size={18} />} onClick={() => (plus.close(), setDialog("contact"))}>
            Contact
          </MenuItem>
        </Popover>
      )}
    </div>
  );
});

export default Composer;
