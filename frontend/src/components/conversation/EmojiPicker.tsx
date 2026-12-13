"use client";
// Signal-style emoji panel: Emoji / Stickers / GIFs tabs, each with search or a grid and a category bar.
import { useMemo, useRef, useState } from "react";
import { Car, Dog, Flag, Lightbulb, Search, Smile, Soup, SquareAsterisk, Volleyball } from "@/components/iconset";
import { EMOJI_CATEGORIES } from "@/lib/emoji";
import type { GifResult } from "@/lib/types";
import { GifPicker, StickerPicker } from "./Extras";
import { Popover } from "../ui";

// One icon per category, in the same order as EMOJI_CATEGORIES (and Signal's bar).
const CAT_ICONS = [Smile, Dog, Soup, Volleyball, Car, Lightbulb, SquareAsterisk, Flag];

export default function EmojiPicker({
  anchor,
  onPick,
  onSticker,
  onGif,
  onClose,
}: {
  anchor: DOMRect;
  onPick: (e: string) => void;
  /** Without these (e.g. when picking a reaction) only the emoji grid is shown. */
  onSticker?: (id: string) => void;
  onGif?: (g: GifResult) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"emoji" | "stickers" | "gifs">("emoji");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState(0);
  const gridRef = useRef<HTMLDivElement>(null);

  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return null;
    return EMOJI_CATEGORIES.flatMap((c) =>
      c.emoji.filter((e) => c.keywords?.[e]?.includes(t) || c.name.toLowerCase().includes(t)),
    );
  }, [q]);

  const jump = (i: number) => {
    setCat(i);
    gridRef.current?.querySelector(`[data-cat="${i}"]`)?.scrollIntoView({ block: "start" });
  };

  return (
    <Popover anchor={anchor} onClose={onClose} placement="above" className="emoji-picker">
      {onSticker && onGif && (
        <div className="emoji-tabs" role="tablist">
          {(["emoji", "stickers", "gifs"] as const).map((t) => (
            <button
              key={t}
              className={tab === t ? "on" : ""}
              onClick={() => setTab(t)}
              role="tab"
              aria-selected={tab === t}
            >
              {t === "emoji" ? "Emoji" : t === "stickers" ? "Stickers" : "GIFs"}
            </button>
          ))}
        </div>
      )}
      {tab === "stickers" && onSticker ? (
        <StickerPicker onPick={onSticker} />
      ) : tab === "gifs" && onGif ? (
        <GifPicker onPick={onGif} />
      ) : (
        <>
          <div className="search">
            <Search size={16} className="lead" />
            <input
              autoFocus
              placeholder="Search emoji"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              style={{ height: 32 }}
              aria-label="Search emoji"
            />
          </div>
          <div className="emoji-grid" ref={gridRef} style={{ marginTop: 6 }}>
            {results
              ? results.map((e, i) => (
                  <button key={i} onClick={() => onPick(e)} aria-label={e}>
                    {e}
                  </button>
                ))
              : EMOJI_CATEGORIES.map((c, ci) => (
                  <div key={c.name} style={{ display: "contents" }}>
                    <div className="emoji-grid-title" data-cat={ci} style={{ gridColumn: "1 / -1" }}>
                      {c.name}
                    </div>
                    {c.emoji.map((e, i) => (
                      <button key={c.name + i} onClick={() => onPick(e)} aria-label={e}>
                        {e}
                      </button>
                    ))}
                  </div>
                ))}
            {results && results.length === 0 && (
              <div className="empty-note" style={{ gridColumn: "1 / -1" }}>
                No emoji found
              </div>
            )}
          </div>
          <div className="emoji-cats">
            {EMOJI_CATEGORIES.map((c, i) => {
              const Icon = CAT_ICONS[i] ?? Smile;
              return (
                <button
                  key={c.name}
                  className={cat === i ? "on" : ""}
                  onClick={() => jump(i)}
                  aria-label={c.name}
                  title={c.name}
                >
                  <Icon size={18} />
                </button>
              );
            })}
          </div>
        </>
      )}
    </Popover>
  );
}
