// Round avatar: photo if set, otherwise initials on the person's colour; group / Note to Self / unknown icons.
import { Camera, NotebookText, User as UserIcon, Users } from "@/components/iconset";
import { fileUrl } from "@/lib/api";
import { initials } from "@/lib/format";

// Signal's avatar palette: soft background with a strong foreground of the same hue.
export const AVATAR_COLORS: Record<string, { bg: string; fg: string }> = {
  A100: { bg: "#e3e3fe", fg: "#3838f5" },
  A110: { bg: "#dde7fc", fg: "#1251d3" },
  A120: { bg: "#d8e8f0", fg: "#086da0" },
  A130: { bg: "#cde4cd", fg: "#067906" },
  A140: { bg: "#eae0fd", fg: "#661aff" },
  A150: { bg: "#f5e3fe", fg: "#9f00f0" },
  A160: { bg: "#f6d8ec", fg: "#b8057c" },
  A170: { bg: "#f5d7d7", fg: "#be0404" },
  A180: { bg: "#fef5d0", fg: "#836b01" },
  A190: { bg: "#eae6d5", fg: "#7d6f40" },
  A200: { bg: "#d2d2dc", fg: "#4f4f6d" },
  A210: { bg: "#d7d7d9", fg: "#5c5c5c" },
};

type Props = {
  name: string;
  color?: string;
  url?: string | null;
  size?: number;
  kind?: "person" | "group" | "note" | "unknown";
  online?: boolean;
  onCamera?: () => void;
};

export default function Avatar({ name, color = "A110", url, size = 48, kind = "person", online, onCamera }: Props) {
  // Groups and unknown contacts use Signal's lavender default.
  const c = kind === "group" || kind === "unknown" ? AVATAR_COLORS.A100 : (AVATAR_COLORS[color] ?? AVATAR_COLORS.A110);
  const noteColors = { bg: "#cde4cd", fg: "#067906" };
  const palette = kind === "note" ? noteColors : c;
  const text = initials(name);
  const icon = Math.round(size * 0.5);
  return (
    <span
      className="avatar"
      style={{
        width: size,
        height: size,
        background: url ? "transparent" : palette.bg,
        color: palette.fg,
        fontSize: Math.round(size * 0.42),
      }}
      aria-hidden
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={fileUrl(url)} alt="" />
      ) : kind === "group" ? (
        <Users size={icon} />
      ) : kind === "note" ? (
        <NotebookText size={icon} />
      ) : kind === "unknown" || !text ? (
        <UserIcon size={icon} />
      ) : (
        text
      )}
      {online && <span className="online" />}
      {onCamera && (
        <button
          className="cam"
          onClick={(e) => {
            e.stopPropagation();
            onCamera();
          }}
          aria-label="Change photo"
        >
          <Camera size={15} />
        </button>
      )}
    </span>
  );
}
