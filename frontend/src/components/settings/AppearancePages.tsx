"use client";
// Appearance › Chat color.
import { CHAT_COLORS } from "@/lib/format";
import { useApp } from "@/store/AppStore";
import { Top, type Page } from "./shared";

export function ChatColorPage({ go }: { go: (p: Page) => void }) {
  const { state, actions } = useApp();
  const current = (state.settings.extra.chatColor as string) ?? "Ultramarine";
  return (
    <>
      <Top title="Chat color" onBack={() => go("appearance")} />
      <div className="page">
        <div className="page-inner">
          <div className="color-preview">
            <div className="msg-row in">
              <div className="bubble">Hi! Pick the colour for your messages.</div>
            </div>
            <div className="msg-row out">
              <div className="bubble">This is how my messages will look ✨</div>
            </div>
          </div>
          <div className="color-grid" role="radiogroup" aria-label="Chat color">
            {CHAT_COLORS.map((c) => (
              <button
                key={c.name}
                role="radio"
                aria-checked={current === c.name}
                aria-label={c.name}
                title={c.name}
                className={`swatch ${current === c.name ? "on" : ""}`}
                style={{ background: c.value }}
                onClick={() => actions.updateSettings({ extra: { ...state.settings.extra, chatColor: c.name } })}
              />
            ))}
          </div>
          <div style={{ marginTop: 16 }}>
            <button
              className="btn small"
              onClick={() => actions.updateSettings({ extra: { ...state.settings.extra, chatColor: "Ultramarine" } })}
            >
              Reset chat color
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

/** Settings > Linked devices: every browser signed in to this account; link a new one with its code. */
