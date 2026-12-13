// Custom-drawn icons for things Lucide doesn't have in Signal's style.
import type { MessageStatus } from "@/lib/types";

/**
 * Delivery status, drawn in Signal's "circle" style:
 * sending = dotted circle, sent = one check circle,
 * delivered = two outlined circles, read = two filled circles.
 */
export function StatusIcon({ status, size = 14 }: { status: MessageStatus | null; size?: number }) {
  if (!status) return null;
  const label = { sending: "Sending", sent: "Sent", delivered: "Delivered", read: "Read", failed: "Failed" }[status];
  if (status === "failed") {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" aria-label={label} role="img">
        <circle cx="8" cy="8" r="7" fill="#d00b0b" />
        <path d="M8 4.2v4.6" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="8" cy="11.4" r="1" fill="#fff" />
      </svg>
    );
  }
  if (status === "sending") {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" aria-label={label} role="img" className="spin-slow">
        <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.2 2.4" />
      </svg>
    );
  }
  const check = (cx: number, filled: boolean) => (
    <g>
      <circle cx={cx} cy="8" r="6.25" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" />
      <path
        d={`M${cx - 2.8} 8.1l1.9 1.9 3.7-3.9`}
        fill="none"
        stroke={filled ? "var(--check-on-fill, #fff)" : "currentColor"}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  );
  if (status === "sent") {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" aria-label={label} role="img">
        {check(8, false)}
      </svg>
    );
  }
  const filled = status === "read";
  return (
    <svg width={size * 1.45} height={size} viewBox="0 0 23 16" aria-label={label} role="img">
      {check(8, filled)}
      {/* second circle, masked by a background-coloured ring so they overlap cleanly */}
      <circle cx="15" cy="8" r="7.6" fill="var(--status-gap, transparent)" />
      {check(15, filled)}
    </svg>
  );
}

export function TimerIcon({ fraction = 1, size = 12 }: { fraction?: number; size?: number }) {
  const r = 5;
  const circ = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" aria-label="Disappearing message" role="img">
      <circle cx="7" cy="7" r={r} fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="2" />
      <circle
        cx="7"
        cy="7"
        r={r}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeDasharray={`${circ * Math.max(0, Math.min(1, fraction))} ${circ}`}
        transform="rotate(-90 7 7)"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Outline speech bubble with a dashed ring, used on the empty "welcome" screen. */
export function WelcomeMark({ size = 96 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" aria-hidden>
      <circle cx="48" cy="46" r="40" fill="none" stroke="currentColor" strokeWidth="4" strokeDasharray="7 5" />
      <path
        d="M48 16c-16.6 0-30 12-30 27 0 7.4 3.2 14.1 8.5 18.9L24 74l12.8-5.4c3.5 1.2 7.3 1.8 11.2 1.8 16.6 0 30-12 30-27S64.6 16 48 16z"
        fill="currentColor"
      />
    </svg>
  );
}

/** Signal-style Stories tab icon: a card with another card peeking out behind it. */
export function StoriesIcon({ size = 22, filled = false }: { size?: number; filled?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <path d="M6.5 5.5 4.6 6.3a1.6 1.6 0 0 0-.9 2l3.4 9.8" strokeLinecap="round" />
      <rect x="8" y="3" width="12" height="18" rx="2.6" fill={filled ? "currentColor" : "none"} />
    </svg>
  );
}

/** Heart with a small plus — Signal's "React" hover button. */
export function ReactIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12.5 19.5 12 20l-7.2-7.1A4.6 4.6 0 0 1 11.3 6.4l.7.7.7-.7a4.6 4.6 0 0 1 7.8 3.6" />
      <path d="M18 14v6M15 17h6" />
    </svg>
  );
}
