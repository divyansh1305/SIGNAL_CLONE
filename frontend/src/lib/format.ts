// Date/time and size formatting in the style Signal uses.

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export const parse = (iso: string) => new Date(iso);

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** Conversation list timestamp: "Now", "5m", "3:42 PM", "Mon", "Mar 4". */
export function listTime(iso: string, now = new Date()): string {
  const d = parse(iso);
  const diff = now.getTime() - d.getTime();
  if (diff < MIN) return "Now";
  if (diff < HOUR) return `${Math.floor(diff / MIN)}m`;
  if (sameDay(d, now)) return clock(d);
  if (diff < 6 * DAY) return d.toLocaleDateString([], { weekday: "short" });
  if (d.getFullYear() === now.getFullYear()) return d.toLocaleDateString([], { month: "short", day: "numeric" });
  return d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

/** Time inside a bubble. Signal shows relative time for very recent messages. */
export function bubbleTime(iso: string, now = new Date()): string {
  const d = parse(iso);
  const diff = now.getTime() - d.getTime();
  if (diff < MIN) return "Now";
  if (diff < HOUR) return `${Math.floor(diff / MIN)}m`;
  return clock(d);
}

/** "8:53 pm" — Signal uses a lowercase am/pm. */
export function clock(d: Date): string {
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace("AM", "am").replace("PM", "pm");
}

/** "Sat, Dec 13 at 2:43 am" for message details. */
export function fullDate(iso: string): string {
  const d = parse(iso);
  return `${d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" })} at ${clock(d)}`;
}

/** Date separator in the timeline: "Today", "Yesterday", "Monday", "March 4, 2025". */
export function dayLabel(iso: string, now = new Date()): string {
  const d = parse(iso);
  if (sameDay(d, now)) return "Today";
  const y = new Date(now.getTime() - DAY);
  if (sameDay(d, y)) return "Yesterday";
  if (now.getTime() - d.getTime() < 6 * DAY) return d.toLocaleDateString([], { weekday: "long" });
  if (d.getFullYear() === now.getFullYear())
    return d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
  return d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

export const dayKey = (iso: string) => parse(iso).toDateString();

/** "Last seen 5 minutes ago" (mocked presence, as allowed by the brief). */
export function lastSeen(iso: string | null, now = new Date()): string {
  if (!iso) return "";
  const diff = now.getTime() - parse(iso).getTime();
  if (diff < MIN) return "Last seen just now";
  if (diff < HOUR) {
    const m = Math.floor(diff / MIN);
    return `Last seen ${m} minute${m === 1 ? "" : "s"} ago`;
  }
  if (diff < DAY) {
    const h = Math.floor(diff / HOUR);
    return `Last seen ${h} hour${h === 1 ? "" : "s"} ago`;
  }
  return `Last seen ${parse(iso).toLocaleDateString([], { month: "short", day: "numeric" })}`;
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Signal's disappearing-message choices, in Signal's order ("Custom time…" is extra). */
export const TIMER_OPTIONS: { label: string; seconds: number }[] = [
  { label: "Off", seconds: 0 },
  { label: "4 weeks", seconds: 2419200 },
  { label: "1 week", seconds: 604800 },
  { label: "1 day", seconds: 86400 },
  { label: "8 hours", seconds: 28800 },
  { label: "1 hour", seconds: 3600 },
  { label: "5 minutes", seconds: 300 },
  { label: "30 seconds", seconds: 30 },
];

export const TIMER_UNITS = [
  { label: "seconds", seconds: 1, max: 59 },
  { label: "minutes", seconds: 60, max: 59 },
  { label: "hours", seconds: 3600, max: 23 },
  { label: "days", seconds: 86400, max: 6 },
  { label: "weeks", seconds: 604800, max: 4 },
];

/** "1 hour", "4 weeks", "90 seconds"… (Off for 0). */
export function timerLabel(s: number): string {
  if (!s) return "Off";
  for (const [unit, n] of [
    ["week", 604800],
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
    ["second", 1],
  ] as const) {
    if (s >= n && s % n === 0) {
      const v = s / n;
      return `${v} ${unit}${v === 1 ? "" : "s"}`;
    }
  }
  return `${s} seconds`;
}

export const MUTE_OPTIONS = [
  { label: "Mute for one hour", seconds: 3600 },
  { label: "Mute for eight hours", seconds: 28800 },
  { label: "Mute for one day", seconds: 86400 },
  { label: "Mute for one week", seconds: 604800 },
  { label: "Mute always", seconds: -1 },
];

/** Short countdown shown on a disappearing message: "29s", "4m", "1h", "6d". */
export function shortCountdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.ceil(s / 60)}m`;
  if (s < 86400) return `${Math.ceil(s / 3600)}h`;
  return `${Math.ceil(s / 86400)}d`;
}

export const initials = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "";
  const first = [...parts[0]][0] ?? "";
  const last = parts.length > 1 ? ([...parts[parts.length - 1]][0] ?? "") : "";
  return (first + last).toUpperCase();
};

/** Appearance > Chat color. Solid colours and gradients in the spirit of Signal's palette. */
export const CHAT_COLORS: { name: string; value: string }[] = [
  { name: "Ultramarine", value: "#2e5ce6" },
  { name: "Crimson", value: "#cf163e" },
  { name: "Vermilion", value: "#c73f0a" },
  { name: "Burlap", value: "#6f6a58" },
  { name: "Forest", value: "#3b7845" },
  { name: "Wintergreen", value: "#1d8663" },
  { name: "Teal", value: "#077d92" },
  { name: "Blue", value: "#336ba3" },
  { name: "Indigo", value: "#6058ca" },
  { name: "Violet", value: "#9932c8" },
  { name: "Plum", value: "#aa377a" },
  { name: "Taupe", value: "#8f616a" },
  { name: "Steel", value: "#71717f" },
  { name: "Ember", value: "linear-gradient(180deg, #e57c00, #5e0000)" },
  { name: "Midnight", value: "linear-gradient(180deg, #2c2c3a, #787891)" },
  { name: "Infinite", value: "linear-gradient(192deg, #ff6c00, #3b3bee)" },
  { name: "Lagoon", value: "linear-gradient(180deg, #004066, #32867d)" },
  { name: "Fluorescent", value: "linear-gradient(192deg, #ec13dd, #1b36c6)" },
  { name: "Basil", value: "linear-gradient(180deg, #2f9373, #077343)" },
  { name: "Sublime", value: "linear-gradient(180deg, #6281d5, #974460)" },
  { name: "Sea", value: "linear-gradient(180deg, #498fd4, #2c66a0)" },
  { name: "Tangerine", value: "linear-gradient(192deg, #db7133, #911231)" },
];
