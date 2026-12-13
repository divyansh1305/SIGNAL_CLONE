"use client";
// Far-left navigation (Signal Desktop "nav tabs"): ☰ hide tabs, Chats, Calls, Stories … Settings.
import { Menu, MessageCircle, Phone, Settings } from "@/components/iconset";
import { useApp, type View } from "@/store/AppStore";
import { StoriesIcon } from "./Icons";

export default function NavRail() {
  const { state, actions } = useApp();
  const unread = Object.values(state.conversations).filter(
    (c) => !c.muted && !c.archived && (c.unread_count > 0 || c.marked_unread),
  ).length;

  const tab = (view: View, label: string, icon: (active: boolean) => React.ReactNode, badge?: number) => {
    const active = state.view === view;
    return (
      <button
        className={`rail-btn ${active ? "active" : ""}`}
        onClick={() => actions.set({ view, panel: null })}
        aria-label={label}
        aria-current={active}
        title={label}
      >
        {icon(active)}
        <span className="rail-label">{label}</span>
        {!!badge && <span className="badge">{badge > 99 ? "99+" : badge}</span>}
      </button>
    );
  };

  if (state.navCollapsed) return null;

  return (
    <nav className="rail" aria-label="Tabs">
      <div className="rail-top">
        <button
          className="rail-btn rail-hamburger"
          onClick={() => actions.set({ navCollapsed: true })}
          aria-label="Hide tabs"
          title="Hide tabs"
        >
          <Menu size={22} />
        </button>
        {tab(
          "chats",
          "Chats",
          (a) => (
            <MessageCircle size={22} fill={a ? "currentColor" : "none"} />
          ),
          unread,
        )}
        {tab("calls", "Calls", (a) => (
          <Phone size={21} fill={a ? "currentColor" : "none"} />
        ))}
        {tab("stories", "Stories", (a) => (
          <StoriesIcon filled={a} />
        ))}
      </div>
      <div className="rail-spacer" />
      <div className="rail-bottom">
        {tab("settings", "Settings", () => (
          <Settings size={22} />
        ))}
      </div>
    </nav>
  );
}
