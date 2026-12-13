"use client";
// Top-level layout once logged in (tab rail · left pane · main pane), the Calls and Stories
// tabs (placeholders styled like Signal's empty states) and global keyboard shortcuts.
import { useEffect } from "react";
import { Link2, ListFilter, MoreHorizontal, Phone, PhoneCall, Plus, Search } from "@/components/iconset";
import { useApp } from "@/store/AppStore";
import JoinGroupModal from "./JoinGroupModal";
import { StoriesPane, StoryViewer } from "./stories/Stories";
import ChatListPane, { ShowTabsButton, sortConversations } from "./left/ChatListPane";
import { FindPane, NewChatPane, NewGroupPane } from "./left/NewChatPane";
import ConversationView from "./conversation/ConversationView";
import SettingsView from "./settings/SettingsView";
import NavRail from "./NavRail";
import { StoriesIcon, WelcomeMark } from "./Icons";
import { Modal } from "./ui";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? "⌘" : "Ctrl";

const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: [MOD, "N"], label: "Start new chat" },
  { keys: [MOD, "Shift", "N"], label: "Create a new group" },
  { keys: [MOD, "F"], label: "Search" },
  { keys: [MOD, "Shift", "F"], label: "Search in chat" },
  { keys: ["Alt", "↑"], label: "Previous chat" },
  { keys: ["Alt", "↓"], label: "Next chat" },
  { keys: [MOD, ","], label: "Settings" },
  { keys: [MOD, "Shift", "M"], label: "Mute / unmute chat" },
  { keys: [MOD, "Shift", "U"], label: "Mark chat as unread" },
  { keys: [MOD, "Shift", "D"], label: "Open chat settings" },
  { keys: ["↑"], label: "Edit last message (empty composer)" },
  { keys: ["Enter"], label: "Send message" },
  { keys: ["Shift", "Enter"], label: "New line" },
  { keys: ["Esc"], label: "Close panel · cancel reply or edit" },
  { keys: [MOD, "/"], label: "Show keyboard shortcuts" },
];

function useShortcuts() {
  const { state, actions } = useApp();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = isMac ? e.metaKey : e.ctrlKey;
      const k = e.key.toLowerCase();
      const conv = state.activeId ? state.conversations[state.activeId] : null;
      const ordered = sortConversations(Object.values(state.conversations).filter((c) => !c.archived));
      const go = (patch: Parameters<typeof actions.set>[0]) => {
        e.preventDefault();
        actions.set(patch);
      };

      if (mod && k === "/") go({ shortcutsOpen: !state.shortcutsOpen });
      else if (mod && e.shiftKey && k === "n") go({ view: "chats", leftPanel: "newGroup" });
      else if (mod && !e.shiftKey && k === "n") go({ view: "chats", leftPanel: "newChat" });
      else if (mod && e.shiftKey && k === "f" && conv)
        go({ view: "chats", leftPanel: "list", searchScope: conv.id, searchFocusTick: Date.now() });
      else if (mod && !e.shiftKey && k === "f")
        go({ view: "chats", leftPanel: "list", searchScope: null, searchFocusTick: Date.now() });
      else if (mod && k === ",") go({ view: "settings" });
      else if (mod && e.shiftKey && k === "m" && conv) {
        e.preventDefault();
        actions.updateConversation(conv.id, { mute_seconds: conv.muted ? 0 : -1 });
        actions.toast(conv.muted ? "Notifications unmuted" : "Notifications muted");
      } else if (mod && e.shiftKey && k === "u" && conv) {
        e.preventDefault();
        actions.updateConversation(conv.id, { marked_unread: true });
      } else if (mod && e.shiftKey && k === "d" && conv) go({ panel: state.panel ? null : { kind: "settings" } });
      else if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown") && ordered.length) {
        e.preventDefault();
        const i = ordered.findIndex((c) => c.id === state.activeId);
        const next = e.key === "ArrowUp" ? Math.max(0, i - 1) : Math.min(ordered.length - 1, i + 1);
        actions.openConversation(ordered[i < 0 ? 0 : next].id);
      } else if (e.key === "Escape" && !e.defaultPrevented) {
        if (state.shortcutsOpen) actions.set({ shortcutsOpen: false });
        else if (state.panel) actions.set({ panel: null });
        else if (state.searchScope !== null) actions.set({ searchScope: null });
        else if (state.leftPanel !== "list") actions.set({ leftPanel: "list" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state, actions]);
}

function ShortcutsModal() {
  const { actions } = useApp();
  return (
    <Modal title="Keyboard shortcuts" onClose={() => actions.set({ shortcutsOpen: false })} width={480}>
      {SHORTCUTS.map((s) => (
        <div key={s.label} className="shortcut-row">
          <span>{s.label}</span>
          <span className="keys">
            {s.keys.map((k, i) => (
              <kbd key={i} className="kbd">
                {k}
              </kbd>
            ))}
          </span>
        </div>
      ))}
    </Modal>
  );
}

function LeftPane() {
  const { state } = useApp();
  switch (state.leftPanel) {
    case "newChat":
      return <NewChatPane />;
    case "newGroup":
      return <NewGroupPane />;
    case "findByPhone":
      return <FindPane by="phone" />;
    case "findByUsername":
      return <FindPane by="username" />;
    case "archived":
      return <ChatListPane archived />;
    default:
      return <ChatListPane />;
  }
}

function CallsPane() {
  const { actions } = useApp();
  const soon = () => actions.toast("Calls are coming soon");
  return (
    <>
      <div className="pane-header">
        <ShowTabsButton />
        <h1>Calls</h1>
        <button className="icon-btn" onClick={soon} aria-label="New call" title="New call">
          <PhoneCall size={19} />
        </button>
        <button className="icon-btn" onClick={soon} aria-label="More actions">
          <MoreHorizontal size={20} />
        </button>
      </div>
      <div className="pane-search">
        <div className="search">
          <Search size={16} className="lead" />
          <input placeholder="Search" aria-label="Search calls" />
        </div>
        <button className="icon-btn round" onClick={soon} aria-label="Filter by missed" title="Filter by missed">
          <ListFilter size={18} strokeWidth={1.8} />
        </button>
      </div>
      <div className="pane-scroll">
        <button className="list-row" onClick={soon}>
          <span className="round-icon">
            <Link2 size={18} />
          </span>
          Create a Call Link
        </button>
        <div className="empty-note">No recent calls</div>
      </div>
    </>
  );
}

function Welcome() {
  const { actions } = useApp();
  return (
    <div className="welcome">
      <div style={{ color: "var(--text)" }}>
        <WelcomeMark size={96} />
      </div>
      <h2>Welcome to Signal Clone</h2>
      <p>
        See{" "}
        <a href="#" onClick={(e) => (e.preventDefault(), actions.set({ shortcutsOpen: true }))}>
          keyboard shortcuts
        </a>{" "}
        to get around faster
      </p>
      <div className="foot">A student project · encryption is simulated</div>
    </div>
  );
}

export default function AppShell() {
  const { state } = useApp();
  useShortcuts();
  const active = state.activeId ? state.conversations[state.activeId] : null;
  // On phones only one pane is visible: the list, or (when something is open) the main pane.
  const detailOpen = state.view === "chats" ? !!active : state.view === "stories" ? !!state.storyOpen : false;

  return (
    <div className={`app ${detailOpen ? "detail-open" : ""}`}>
      <NavRail />
      <div className="app-body">
        {state.view === "settings" ? (
          <SettingsView />
        ) : (
          <>
            <aside className="left-pane" aria-label="Chats">
              {state.view === "chats" ? <LeftPane /> : state.view === "calls" ? <CallsPane /> : <StoriesPane />}
            </aside>
            <main className="main-pane">
              {!state.connected && <div className="conn-banner">Connecting…</div>}
              {state.view === "calls" ? (
                <div className="welcome">
                  <div className="placeholder-hint">
                    <Phone size={28} />
                    <span>
                      Click <PhoneCall size={14} style={{ verticalAlign: -2 }} /> to start a new voice or video call.
                    </span>
                  </div>
                </div>
              ) : state.view === "stories" && state.storyOpen ? (
                <StoryViewer />
              ) : state.view === "stories" ? (
                <div className="welcome">
                  <div className="placeholder-hint">
                    <StoriesIcon size={30} />
                    <span>
                      Click <Plus size={14} style={{ verticalAlign: -2 }} /> to add an update.
                    </span>
                  </div>
                </div>
              ) : active ? (
                <ConversationView key={active.id} conv={active} />
              ) : (
                <Welcome />
              )}
            </main>
          </>
        )}
      </div>
      {state.shortcutsOpen && <ShortcutsModal />}
      <JoinGroupModal />
    </div>
  );
}
