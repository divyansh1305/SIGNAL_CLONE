/**
 * App icon set.
 *
 * The most visible icons are drawn here by hand (our own paths on a 24×24 grid, rounded
 * 1.8 px strokes) so they read like a native messaging app: bolder, rounder and centred.
 * Everything else falls through to lucide-react, so components import every icon from
 * this one module and the set stays consistent.
 */
import type { CSSProperties, ReactNode, SVGProps } from "react";

export * from "lucide-react";

type IconProps = Omit<SVGProps<SVGSVGElement>, "ref"> & {
  size?: number | string;
  strokeWidth?: number | string;
  absoluteStrokeWidth?: boolean;
  className?: string;
  style?: CSSProperties;
};

function make(name: string, body: ReactNode) {
  function Icon({ size = 24, strokeWidth = 1.8, absoluteStrokeWidth: _a, className, ...rest }: IconProps) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden={rest["aria-label"] ? undefined : true}
        className={`icon icon-${name}${className ? ` ${className}` : ""}`}
        {...rest}
      >
        {body}
      </svg>
    );
  }
  Icon.displayName = name;
  return Icon;
}

const dot = (cx: number, cy: number, r = 1.7) => <circle cx={cx} cy={cy} r={r} fill="currentColor" stroke="none" />;

// ---------------------------------------------------------------- navigation
export const Menu = make("menu", <path d="M4 7h16M4 12h16M4 17h16" />);
export const ChevronRight = make("chevron-right", <path d="M9.5 5.5 16 12l-6.5 6.5" />);
export const ChevronLeft = make("chevron-left", <path d="M14.5 5.5 8 12l6.5 6.5" />);
export const ChevronDown = make("chevron-down", <path d="M5.5 9.5 12 16l6.5-6.5" />);
export const Plus = make("plus", <path d="M12 4.5v15M4.5 12h15" />);
export const X = make("x", <path d="M6 6l12 12M18 6 6 18" />);
export const MoreHorizontal = make(
  "more",
  <>
    {dot(5.5, 12)}
    {dot(12, 12)}
    {dot(18.5, 12)}
  </>,
);
export const Search = make(
  "search",
  <>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="m15.5 15.5 4.5 4.5" />
  </>,
);
/** Centred, shortening lines (the chat list's unread filter). */
export const ListFilter = make("filter", <path d="M4 7h16M7 12h10M10 17h4" />);

// ---------------------------------------------------------------- chat list / header
export const SquarePen = make(
  "compose",
  <>
    <path d="M11.5 4H7.5A3.5 3.5 0 0 0 4 7.5v9A3.5 3.5 0 0 0 7.5 20h9a3.5 3.5 0 0 0 3.5-3.5v-4" />
    <path d="M17.4 3.6a2.05 2.05 0 0 1 2.9 2.9l-7.4 7.4-3.6.9.9-3.6z" />
  </>,
);
export const Video = make(
  "video",
  <>
    <rect x="2.5" y="6" width="13" height="12" rx="3.2" />
    <path d="m15.5 10.4 4.3-2.5a.9.9 0 0 1 1.4.8v6.6a.9.9 0 0 1-1.4.8l-4.3-2.5" />
  </>,
);
export const Phone = make(
  "phone",
  <path d="M8.1 3.6 9.8 7.3a1.3 1.3 0 0 1-.3 1.5L8 10.2a11 11 0 0 0 5.8 5.8l1.4-1.5a1.3 1.3 0 0 1 1.5-.3l3.7 1.7a1.2 1.2 0 0 1 .7 1.4 4.4 4.4 0 0 1-4.3 3.3C9.9 20.6 3.4 14.1 3.4 7.2a4.4 4.4 0 0 1 3.3-4.3 1.2 1.2 0 0 1 1.4.7z" />,
);
export const MessageCircle = make(
  "chat",
  <path d="M12 3.5a8.5 8.5 0 0 0-7.3 12.9l-1.1 4.1 4.1-1.1A8.5 8.5 0 1 0 12 3.5z" />,
);
/** Chat bubble with a dot: "Mark as unread". */
export const MessageCircleMore = make(
  "chat-unread",
  <>
    <path d="M13.2 3.6A8.5 8.5 0 0 0 4.7 16.4l-1.1 4.1 4.1-1.1A8.5 8.5 0 0 0 20.4 10.8" />
    {dot(18.6, 5.4, 2.4)}
  </>,
);

// ---------------------------------------------------------------- menus
export const Timer = make(
  "timer",
  <>
    <circle cx="12" cy="13.5" r="7.5" />
    <path d="M12 13.5V9.6M10 2.8h4M18.4 6.6l1.3-1.3" />
  </>,
);
export const BellOff = make(
  "bell-off",
  <>
    <path d="M18 15.2V11a6 6 0 0 0-9.4-4.9" />
    <path d="M6.3 8.6A6 6 0 0 0 6 11v4.2l-1.5 2.3h12" />
    <path d="M10 20.3a2.3 2.3 0 0 0 4 0M4 4l16 16" />
  </>,
);
export const Bell = make(
  "bell",
  <>
    <path d="M6 11a6 6 0 0 1 12 0v4.2l1.5 2.3h-15L6 15.2z" />
    <path d="M10 20.3a2.3 2.3 0 0 0 4 0" />
  </>,
);
export const Images = make(
  "media",
  <>
    <rect x="7" y="3" width="14" height="14" rx="3" />
    <path d="M17 21H6.5A3.5 3.5 0 0 1 3 17.5V7" />
    <circle cx="11.6" cy="7.6" r="1.3" />
    <path d="m7.2 14.2 3.4-3.3 2.8 2.8 1.9-1.9 3.4 3.4" />
  </>,
);
export const CircleCheck = make(
  "select",
  <>
    <circle cx="12" cy="12" r="8.8" />
    <path d="m8 12.3 2.8 2.8L16.2 9.6" />
  </>,
);
export const Pin = make(
  "pin",
  <>
    <path d="M14.1 3.7 20.3 9.9a.8.8 0 0 1-.3 1.3l-2.5.9-3.3 3.3.3 3a.8.8 0 0 1-1.4.7L5.2 11.2a.8.8 0 0 1 .7-1.4l3 .3 3.3-3.3.9-2.5a.8.8 0 0 1 1.3-.3z" />
    <path d="m8.6 15.4-4.8 4.8" />
  </>,
);
export const PinOff = make(
  "pin-off",
  <>
    <path d="M14.1 3.7 20.3 9.9a.8.8 0 0 1-.3 1.3l-2.5.9-1.2 1.2M11 7.1l1.2-1.2.9-2.5a.8.8 0 0 1 1.3-.3" />
    <path d="m8.9 10.1-3 -.3a.8.8 0 0 0-.7 1.4l7.6 7.6a.8.8 0 0 0 1.4-.7l-.3-3" />
    <path d="m8.6 15.4-4.8 4.8M4 4l16 16" />
  </>,
);
export const Archive = make(
  "archive",
  <>
    <rect x="3.5" y="4" width="17" height="5" rx="1.6" />
    <path d="M5 9v8.3A2.7 2.7 0 0 0 7.7 20h8.6a2.7 2.7 0 0 0 2.7-2.7V9M10 13h4" />
  </>,
);
export const Ban = make(
  "block",
  <>
    <circle cx="12" cy="12" r="8.8" />
    <path d="m5.8 5.8 12.4 12.4" />
  </>,
);
export const Trash2 = make(
  "trash",
  <>
    <path d="M4 6.5h16M9.5 6.5V5A1.5 1.5 0 0 1 11 3.5h2A1.5 1.5 0 0 1 14.5 5v1.5" />
    <path d="m6 6.5.9 12.1a2 2 0 0 0 2 1.9h6.2a2 2 0 0 0 2-1.9L18 6.5M10 10.5v6M14 10.5v6" />
  </>,
);
export const Forward = make("forward", <path d="M13.5 5.5 20 12l-6.5 6.5M20 12H11a7 7 0 0 0-7 7" />);
export const Reply = make("reply", <path d="M10.5 5.5 4 12l6.5 6.5M4 12h9a7 7 0 0 1 7 7" />);
export const Info = make(
  "info",
  <>
    <circle cx="12" cy="12" r="8.8" />
    <path d="M12 11v5.5" />
    {dot(12, 7.8, 1.2)}
  </>,
);

// ---------------------------------------------------------------- composer
export const Smile = make(
  "emoji",
  <>
    <circle cx="12" cy="12" r="8.8" />
    <path d="M8.4 14.2a4.6 4.6 0 0 0 7.2 0" />
    {dot(9, 9.8, 1.25)}
    {dot(15, 9.8, 1.25)}
  </>,
);
export const Mic = make(
  "mic",
  <>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
  </>,
);
export const ArrowUp = make("send", <path d="M12 19.5v-15M5.5 11 12 4.5l6.5 6.5" />);
