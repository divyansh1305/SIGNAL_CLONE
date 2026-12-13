// Message text format: plain text with a few markers, parsed for display.
//
//   *bold*   _italic_   ~strikethrough~   ||spoiler||   `monospace`   @[7] (mention of user 7)
//
// Keeping the markers in the stored body means one TEXT column holds the whole
// message, search still works on the words, and every client renders it the same.
// Mentions store the user id, not the name, so they show the current name (or the
// nickname you gave that person) and notifications know who was mentioned.

import type { Attachment, Conversation } from "./types";

export type Style = "bold" | "italic" | "strike" | "spoiler" | "mono";
export type Segment =
  | { kind: "text"; text: string; styles: Style[] }
  | { kind: "mention"; userId: number; styles: Style[] }
  | { kind: "link"; url: string; styles: Style[] };

const MARKERS: Record<Style, string> = {
  bold: "*",
  italic: "_",
  strike: "~",
  spoiler: "||",
  mono: "`",
};

// A marked span: the marker, then text that does not start or end with a space, then the same marker.
// Markers only count at word edges, so "snake_case_name" or "2*3*4" stay as typed.
const TOKEN =
  /\|\|(?=\S)([\s\S]*?\S)\|\||(?<!\w)\*(?=\S)([\s\S]*?\S)\*(?!\w)|(?<!\w)_(?=\S)([\s\S]*?\S)_(?!\w)|(?<!\w)~(?=\S)([\s\S]*?\S)~(?!\w)|`([^`\n]+)`|@\[(\d+)\]|(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]'])/g;

export function parse(body: string, styles: Style[] = []): Segment[] {
  const out: Segment[] = [];
  let last = 0;
  const re = new RegExp(TOKEN.source, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    if (m.index > last) out.push({ kind: "text", text: body.slice(last, m.index), styles });
    const [, spoiler, bold, italic, strike, mono, mention, url] = m;
    if (spoiler !== undefined) out.push(...parse(spoiler, [...styles, "spoiler"]));
    else if (bold !== undefined) out.push(...parse(bold, [...styles, "bold"]));
    else if (italic !== undefined) out.push(...parse(italic, [...styles, "italic"]));
    else if (strike !== undefined) out.push(...parse(strike, [...styles, "strike"]));
    else if (mono !== undefined) out.push({ kind: "text", text: mono, styles: [...styles, "mono"] });
    else if (mention !== undefined) out.push({ kind: "mention", userId: Number(mention), styles });
    else if (url !== undefined) out.push({ kind: "link", url, styles });
    last = re.lastIndex;
  }
  if (last < body.length) out.push({ kind: "text", text: body.slice(last), styles });
  return out;
}

/** id -> name for everyone in a chat (uses nicknames, since the server already applied them). */
export function memberNames(conv: Conversation | undefined): Record<number, string> {
  const names: Record<number, string> = {};
  for (const m of conv?.members ?? []) names[m.id] = m.display_name;
  if (conv?.other_user) names[conv.other_user.id] = conv.other_user.display_name;
  return names;
}

/** Text without markers, for previews, notifications, copy and search ("Hi @Diya"). Spoilers stay hidden. */
export function plainText(body: string, names: Record<number, string> = {}, revealSpoilers = false): string {
  return parse(body)
    .map((s) => {
      if (s.styles.includes("spoiler") && !revealSpoilers) return "■■■";
      if (s.kind === "mention") return `@${names[s.userId] ?? "Unknown"}`;
      if (s.kind === "link") return s.url;
      return s.text;
    })
    .join("")
    .replace(/(■■■)+/g, "■■■");
}

export function mentionsUser(body: string, userId: number): boolean {
  return !!userId && body.includes(`@[${userId}]`);
}

/** First link in a message, used for the link preview. */
export function firstLink(body: string): string | null {
  return parse(body).find((s) => s.kind === "link")?.url ?? null;
}

export function isVoice(a: Attachment | { mime_type: string; file_name: string }): boolean {
  return a.mime_type.startsWith("audio/") && a.file_name.startsWith("voice-message");
}

export function attachmentLabel(a: Attachment): string {
  if (isVoice(a)) return "🎤 Voice message";
  if (a.mime_type.startsWith("image/gif")) return "GIF";
  if (a.mime_type.startsWith("image/")) return "📷 Photo";
  if (a.mime_type.startsWith("video/")) return "🎥 Video";
  if (a.mime_type.startsWith("audio/")) return "🎧 Audio";
  return `📎 ${a.file_name}`;
}

/** Wrap the selected part of a text field's value with a style marker (or remove it if already wrapped). */
export function toggleStyle(value: string, start: number, end: number, style: Style) {
  const mk = MARKERS[style];
  const before = value.slice(0, start);
  const sel = value.slice(start, end);
  const after = value.slice(end);
  if (before.endsWith(mk) && after.startsWith(mk)) {
    return {
      value: before.slice(0, -mk.length) + sel + after.slice(mk.length),
      start: start - mk.length,
      end: end - mk.length,
    };
  }
  if (sel.startsWith(mk) && sel.endsWith(mk) && sel.length > mk.length * 2) {
    const inner = sel.slice(mk.length, -mk.length);
    return { value: before + inner + after, start, end: start + inner.length };
  }
  // Keep surrounding spaces outside the markers, so "*hello *" never happens.
  const lead = sel.match(/^\s*/)![0];
  const trail = sel.match(/\s*$/)![0];
  const core = sel.slice(lead.length, sel.length - trail.length);
  if (!core) return { value, start, end };
  const wrapped = lead + mk + core + mk + trail;
  return {
    value: before + wrapped + after,
    start: start + lead.length + mk.length,
    end: start + lead.length + mk.length + core.length,
  };
}

/** Convert typed emoticons to emoji (Chats > "Convert typed emoticons to emoji"). */
const EMOTICONS: [RegExp, string][] = [
  [/(^|\s):-?\)(?=\s|$)/g, "$1🙂"],
  [/(^|\s):-?\((?=\s|$)/g, "$1🙁"],
  [/(^|\s):-?D(?=\s|$)/g, "$1😀"],
  [/(^|\s);-?\)(?=\s|$)/g, "$1😉"],
  [/(^|\s):-?[pP](?=\s|$)/g, "$1😛"],
  [/(^|\s):-?[oO](?=\s|$)/g, "$1😮"],
  [/(^|\s):'\((?=\s|$)/g, "$1😢"],
  [/(^|\s)<3(?=\s|$)/g, "$1❤️"],
  [/(^|\s):-?\|(?=\s|$)/g, "$1😐"],
  [/(^|\s)B-?\)(?=\s|$)/g, "$1😎"],
];
export function convertEmoticons(text: string): string {
  return EMOTICONS.reduce((t, [re, emoji]) => t.replace(re, emoji), text);
}
