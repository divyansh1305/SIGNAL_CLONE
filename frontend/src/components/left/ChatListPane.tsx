"use client";
// The left-hand chat list: header (Chats ✎ ⋯), search + unread filter, pinned then recent chats,
// search results (Chats / Contacts) and the Archived Chats view.
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  Camera,
  BellOff,
  ChevronLeft,
  FolderPlus,
  ListFilter,
  Mail,
  Menu,
  MessageCircleMore,
  MoreHorizontal,
  Moon,
  Pin,
  PinOff,
  Search,
  SquarePen,
  Trash2,
  UserRound,
  UsersRound,
  X,
} from "@/components/iconset";
import { api } from "@/lib/api";
import { listTime } from "@/lib/format";
import type { Contact, Conversation, Message } from "@/lib/types";
import { useApp } from "@/store/AppStore";
import Avatar from "../Avatar";
import { Dialog, MenuItem, MenuSeparator, Popover, SubMenu, useAnchor } from "../ui";
import ConversationListItem from "./ConversationListItem";

export function sortConversations(list: Conversation[]) {
  return [...list].sort((a, b) =>
    a.pinned !== b.pinned ? (a.pinned ? -1 : 1) : b.last_activity_at.localeCompare(a.last_activity_at),
  );
}

/** ☰ shown inside pane headers when the tab rail is hidden. */
export function ShowTabsButton() {
  const { state, actions } = useApp();
  if (!state.navCollapsed) return null;
  return (
    <button
      className="icon-btn"
      onClick={() => actions.set({ navCollapsed: false })}
      aria-label="Show tabs"
      title="Show tabs"
    >
      <Menu size={20} />
    </button>
  );
}

/** "Search chat" mode: the chat list search box is scoped to one conversation. */
function ScopedSearch({ conv }: { conv: Conversation }) {
  const { state, actions } = useApp();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Message[] | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => inputRef.current?.focus(), [state.searchFocusTick]);
  useEffect(() => {
    const t = q.trim();
    if (!t) return setResults(null);
    const timer = setTimeout(
      () =>
        api
          .searchChat(conv.id, t)
          .then(setResults)
          .catch(() => setResults([])),
      200,
    );
    return () => clearTimeout(timer);
  }, [q, conv.id]);
  const exit = () => actions.set({ searchScope: null });
  return (
    <>
      <div className="pane-header">
        <ShowTabsButton />
        <h1>Chats</h1>
      </div>
      <div className="pane-search">
        <div className="search scoped">
          <span className="scope-chip">
            <Avatar
              name={conv.name}
              color={conv.avatar_color}
              url={conv.avatar_url}
              size={20}
              kind={conv.type === "group" ? "group" : conv.type === "note" ? "note" : "person"}
            />
            <button onClick={exit} aria-label="Exit chat search" style={{ display: "flex", color: "var(--text-2)" }}>
              <X size={14} />
            </button>
          </span>
          <input
            ref={inputRef}
            placeholder="Search chat"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search chat"
            onKeyDown={(e) => e.key === "Escape" && (q ? setQ("") : exit())}
          />
          {q && (
            <button className="clear" onClick={() => setQ("")} aria-label="Clear Search">
              <X size={14} />
            </button>
          )}
        </div>
      </div>
      <div className="pane-scroll">
        {results && results.length > 0 && <div className="section-title">Messages</div>}
        {results?.map((m) => (
          <button
            key={m.id}
            className="conv-row"
            onClick={() => {
              if (state.activeId !== conv.id) actions.openConversation(conv.id);
              actions.set({ jump: { messageId: m.id, tick: Date.now() }, panel: null });
            }}
          >
            <Avatar
              name={m.sender?.display_name ?? ""}
              color={m.sender?.avatar_color}
              url={m.sender?.avatar_url}
              size={48}
            />
            <span className="body">
              <span className="line">
                <span className="name">{m.sender?.id === state.me?.id ? "You" : m.sender?.display_name}</span>
                <span className="time">{listTime(m.created_at)}</span>
              </span>
              <span className="preview">
                <Highlight text={m.body} term={q.trim()} />
              </span>
            </span>
          </button>
        ))}
        {results && results.length === 0 && (
          <div className="empty-note">
            No results for “{q}” in {conv.name}
          </div>
        )}
      </div>
    </>
  );
}

function Highlight({ text, term }: { text: string; term: string }) {
  const i = text.toLowerCase().indexOf(term.toLowerCase());
  if (!term || i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <strong style={{ color: "var(--text)" }}>{text.slice(i, i + term.length)}</strong>
      {text.slice(i + term.length)}
    </>
  );
}

export default function ChatListPane({ archived = false }: { archived?: boolean }) {
  const { state, actions } = useApp();
  const scoped = state.searchScope !== null ? state.conversations[state.searchScope] : null;
  const [query, setQuery] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [menu, setMenu] = useState<{ rect: DOMRect; conv: Conversation } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Conversation | null>(null);
  const more = useAnchor();
  const searchRef = useRef<HTMLInputElement>(null);

  const convCount = Object.keys(state.conversations).length;
  useEffect(() => {
    api
      .contacts()
      .then(setContacts)
      .catch(() => {});
  }, [convCount]);
  useEffect(() => {
    if (state.searchFocusTick) searchRef.current?.focus();
  }, [state.searchFocusTick]);

  const all = useMemo(() => Object.values(state.conversations), [state.conversations]);
  const q = query.trim().toLowerCase();

  const visible = useMemo(() => {
    if (q) {
      return sortConversations(
        all.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            (c.type === "group" && c.members.some((m) => m.display_name.toLowerCase().includes(q))),
        ),
      );
    }
    let list = all.filter((c) => c.archived === archived);
    if (unreadOnly) list = list.filter((c) => c.unread_count > 0 || c.marked_unread);
    return sortConversations(list);
  }, [all, archived, unreadOnly, q]);

  // Contacts matching the search that don't already have a 1:1 chat in the results.
  const contactHits = q
    ? contacts.filter(
        (c) =>
          (c.user.display_name.toLowerCase().includes(q) ||
            (c.user.phone ?? "").includes(q) ||
            (c.user.username ?? "").includes(q)) &&
          !visible.some((v) => v.type === "direct" && v.other_user?.id === c.user.id),
      )
    : [];
  const archivedCount = all.filter((c) => c.archived).length;

  const soon = (what: string) => actions.toast(`${what} is coming soon`);

  if (scoped && !archived) return <ScopedSearch conv={scoped} />;

  if (archived) {
    return (
      <>
        <div className="pane-header centered">
          <button className="icon-btn" onClick={() => actions.set({ leftPanel: "list" })} aria-label="Back to inbox">
            <ChevronLeft size={22} />
          </button>
          <h2>Archived Chats</h2>
        </div>
        <div className="pane-scroll">
          {visible.length === 0 ? (
            <div className="list-row" style={{ background: "var(--selected)", borderRadius: 0, margin: "0 -12px" }}>
              No archived chats.
            </div>
          ) : (
            visible.map((c) => (
              <ConversationListItem
                key={c.id}
                conv={c}
                selected={state.activeId === c.id}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setMenu({ rect: new DOMRect(e.clientX, e.clientY, 0, 0), conv: c });
                }}
              />
            ))
          )}
        </div>
        {menu && <RowMenu menu={menu} close={() => setMenu(null)} onDelete={setConfirmDelete} />}
        {confirmDelete && <DeleteChatDialog conv={confirmDelete} onClose={() => setConfirmDelete(null)} />}
      </>
    );
  }

  return (
    <>
      <div className="pane-header chats-header">
        {/* Phone layout: your photo opens Settings, like the iPhone app */}
        <button
          className="mobile-only header-avatar"
          aria-label="Your profile"
          onClick={() => actions.set({ view: "settings" })}
        >
          <Avatar name={state.me!.display_name} color={state.me!.avatar_color} url={state.me!.avatar_url} size={35} />
        </button>
        <ShowTabsButton />
        <h1>Chats</h1>
        <div className="mobile-only header-pill">
          <button aria-label="Camera" onClick={() => soon("Camera")}>
            <Camera size={22} strokeWidth={1.7} />
          </button>
          <button aria-label="Compose" onClick={() => actions.set({ leftPanel: "newChat" })}>
            <SquarePen size={21} strokeWidth={1.7} />
          </button>
        </div>
        <button
          className="icon-btn desktop-only"
          title="New chat"
          aria-label="New chat"
          onClick={() => actions.set({ leftPanel: "newChat" })}
        >
          <SquarePen size={20} />
        </button>
        <button
          className={`icon-btn desktop-only ${more.rect ? "active" : ""}`}
          aria-label="More actions"
          onClick={more.open}
        >
          <MoreHorizontal size={20} />
        </button>
      </div>
      {more.rect && (
        <Popover anchor={more.rect} onClose={more.close} align="start">
          <MenuItem
            icon={<Archive size={18} />}
            onClick={() => {
              more.close();
              actions.set({ leftPanel: "archived" });
            }}
          >
            View Archive
          </MenuItem>
          <MenuItem
            icon={<FolderPlus size={18} />}
            onClick={() => {
              more.close();
              soon("Chat folders");
            }}
          >
            Add chat folder
          </MenuItem>
          <SubMenu icon={<Moon size={18} />} label="Notification profile">
            {(close) => (
              <MenuItem
                onClick={() => {
                  close();
                  more.close();
                  soon("Notification profiles");
                }}
              >
                Create profile…
              </MenuItem>
            )}
          </SubMenu>
        </Popover>
      )}

      <div className="pane-search">
        <div className="search">
          <Search size={16} className="lead" />
          <input
            ref={searchRef}
            placeholder={unreadOnly ? "Search unread chats" : "Search"}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setQuery("");
                e.currentTarget.blur();
              }
            }}
          />
          {query && (
            <button className="clear" onClick={() => setQuery("")} aria-label="Clear search">
              <X size={14} />
            </button>
          )}
        </div>
        <button
          className="icon-btn round desktop-only"
          title="Filter by unread"
          aria-pressed={unreadOnly}
          aria-label="Filter by unread"
          onClick={() => setUnreadOnly((v) => !v)}
          style={unreadOnly ? { background: "var(--accent)", color: "#fff" } : undefined}
        >
          <ListFilter size={18} strokeWidth={1.8} />
        </button>
      </div>

      <div className="pane-scroll">
        {unreadOnly && !q && (
          <div className="filter-heading" style={{ padding: "8px 12px 4px" }}>
            Filtered by unread
          </div>
        )}
        {q && visible.length > 0 && <div className="section-title">Chats</div>}
        {visible.map((c) => (
          <ConversationListItem
            key={c.id}
            conv={c}
            selected={state.activeId === c.id}
            onContextMenu={(e) => {
              e.preventDefault();
              setMenu({ rect: new DOMRect(e.clientX, e.clientY, 0, 0), conv: c });
            }}
          />
        ))}
        {contactHits.length > 0 && <div className="section-title">Contacts</div>}
        {contactHits.map((c) => (
          <button key={c.id} className="conv-row" onClick={() => actions.startDirect(c.user.id)}>
            <Avatar name={c.user.display_name} color={c.user.avatar_color} url={c.user.avatar_url} size={48} />
            <span className="body">
              <span className="name">{c.user.display_name}</span>
              <span className="preview">{c.user.about}</span>
            </span>
          </button>
        ))}
        {q && visible.length === 0 && contactHits.length === 0 && (
          <div className="empty-note">No results for “{query}”</div>
        )}
        {!q && unreadOnly && visible.length === 0 && (
          <div className="filter-empty">
            <span>No unread chats</span>
            <button className="btn" onClick={() => setUnreadOnly(false)}>
              Clear filter
            </button>
          </div>
        )}
        {!q && !unreadOnly && archivedCount > 0 && (
          <button
            className="list-row"
            onClick={() => actions.set({ leftPanel: "archived" })}
            style={{ justifyContent: "space-between" }}
          >
            <span style={{ fontWeight: 600 }}>Archived Chats</span>
            <span className="badge gray">{archivedCount}</span>
          </button>
        )}
        {!q && !unreadOnly && all.length === 0 && <EmptyChats />}
      </div>

      {menu && <RowMenu menu={menu} close={() => setMenu(null)} onDelete={setConfirmDelete} />}
      {confirmDelete && <DeleteChatDialog conv={confirmDelete} onClose={() => setConfirmDelete(null)} />}
    </>
  );
}

/** Empty chat list, as in the phone app: "No Chats" plus dismissible "Get Started" cards. */
function EmptyChats() {
  const { state, actions } = useApp();
  const hidden = ((state.settings.extra.getStartedHidden as string) ?? "").split(",");
  const hide = (id: string) =>
    actions.updateSettings({ extra: { ...state.settings.extra, getStartedHidden: [...hidden, id].join(",") } });
  const cards = [
    {
      id: "group",
      label: "New Group",
      icon: <UsersRound size={26} />,
      run: () => actions.set({ leftPanel: "newGroup" }),
    },
    {
      id: "invite",
      label: "Invite Friends",
      icon: <Mail size={26} />,
      run: async () => {
        const text = `Let's chat here: ${window.location.origin}`;
        if (navigator.share) await navigator.share({ text }).catch(() => {});
        else {
          await navigator.clipboard?.writeText(text);
          actions.toast("Invite link copied");
        }
      },
    },
    {
      id: "photo",
      label: "Add Photo",
      icon: <UserRound size={26} />,
      run: () => actions.set({ view: "settings" }),
    },
  ].filter((c) => !hidden.includes(c.id) && !(c.id === "photo" && state.me?.avatar_url));
  return (
    <div className="empty-chats">
      <div className="empty-title">No Chats</div>
      <div className="empty-sub">Recent chats will appear here.</div>
      {cards.length > 0 && (
        <div className="get-started">
          <div className="gs-title">Get Started</div>
          <div className="gs-row">
            {cards.map((c) => (
              <div key={c.id} className={`gs-card gs-${c.id}`}>
                <button className="gs-main" onClick={c.run}>
                  {c.icon}
                  <span>{c.label}</span>
                </button>
                <button className="gs-x" onClick={() => hide(c.id)} aria-label={`Dismiss ${c.label}`}>
                  <X size={16} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Right-click menu on a chat row. */
function RowMenu({
  menu,
  close,
  onDelete,
}: {
  menu: { rect: DOMRect; conv: Conversation };
  close: () => void;
  onDelete: (c: Conversation) => void;
}) {
  const { actions } = useApp();
  const c = menu.conv;
  const unread = c.unread_count > 0 || c.marked_unread;
  const run = (fn: () => unknown) => () => {
    close();
    Promise.resolve(fn()).catch((e) => actions.toast((e as Error).message));
  };
  return (
    <Popover anchor={menu.rect} onClose={close}>
      <MenuItem
        icon={c.pinned ? <PinOff size={18} /> : <Pin size={18} />}
        onClick={run(() => actions.updateConversation(c.id, { pinned: !c.pinned }))}
      >
        {c.pinned ? "Unpin chat" : "Pin chat"}
      </MenuItem>
      <MenuItem
        icon={<MessageCircleMore size={18} />}
        onClick={run(() =>
          unread ? actions.markRead(c.id) : actions.updateConversation(c.id, { marked_unread: true }),
        )}
      >
        {unread ? "Mark as read" : "Mark as unread"}
      </MenuItem>
      <MenuItem
        icon={<BellOff size={18} />}
        onClick={run(() => actions.updateConversation(c.id, { mute_seconds: c.muted ? 0 : -1 }))}
      >
        {c.muted ? "Unmute" : "Mute always"}
      </MenuItem>
      <MenuSeparator />
      <MenuItem
        icon={c.archived ? <ArchiveRestore size={18} /> : <Archive size={18} />}
        onClick={run(async () => {
          await actions.updateConversation(c.id, { archived: !c.archived });
          actions.toast(c.archived ? "Chat unarchived" : "Chat archived", {
            label: "Undo",
            run: () => actions.updateConversation(c.id, { archived: c.archived }),
          });
        })}
      >
        {c.archived ? "Unarchive" : "Archive"}
      </MenuItem>
      <MenuItem icon={<Trash2 size={18} />} onClick={run(() => onDelete(c))}>
        Delete
      </MenuItem>
    </Popover>
  );
}

export function DeleteChatDialog({ conv, onClose }: { conv: Conversation; onClose: () => void }) {
  const { actions } = useApp();
  return (
    <Dialog
      title="Delete chat?"
      text="This chat will be deleted from this device."
      onClose={onClose}
      buttons={[
        {
          label: "Delete",
          kind: "danger",
          onClick: () => actions.deleteChat(conv.id).catch((e) => actions.toast((e as Error).message)),
        },
      ]}
    />
  );
}
