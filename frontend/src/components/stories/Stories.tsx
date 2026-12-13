"use client";
/**
 * Stories: list (mine first, then unviewed, then viewed), text-story composer, photo stories,
 * and a viewer with progress bars, tap/arrow navigation, auto-advance, pause while holding,
 * reply (sent as a direct message), "Viewed by" and delete for your own stories.
 * Stories vanish 24 hours after posting (the server deletes them and pushes an update).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Image as ImageIcon,
  MoreHorizontal,
  Plus,
  Search,
  Trash2,
  Type,
  X,
} from "@/components/iconset";
import { api, fileUrl } from "@/lib/api";
import { lastSeen } from "@/lib/format";
import type { Story, StoryGroup, User } from "@/lib/types";
import { useApp } from "@/store/AppStore";
import Avatar from "../Avatar";
import { ShowTabsButton } from "../left/ChatListPane";
import { Dialog, MenuItem, Modal, Popover, useAnchor } from "../ui";

export const STORY_BACKGROUNDS: Record<string, string> = {
  blue: "#2c6bed",
  purple: "#7a3ec8",
  pink: "#d6337a",
  orange: "#e07b1d",
  green: "#2f8a4e",
  teal: "#0f7d8a",
  dark: "#262628",
  sunset: "linear-gradient(160deg, #f4a259, #c53b62)",
  ocean: "linear-gradient(160deg, #1f6fe0, #19a3a8)",
};

const DURATION = 5000;

function ago(iso: string) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "Now";
  if (mins < 60) return `${mins}m`;
  return `${Math.floor(mins / 60)}h`;
}

/** Small square preview of a story (used in the list and in replies). */
export function StoryThumb({
  story,
  size = 44,
}: {
  story: Pick<Story, "kind" | "text" | "background" | "attachment">;
  size?: number;
}) {
  const style = {
    width: size,
    height: Math.round(size * 1.4),
    background: STORY_BACKGROUNDS[story.background ?? "blue"],
  };
  if (story.kind === "image" && story.attachment)
    // eslint-disable-next-line @next/next/no-img-element
    return (
      <img
        className="story-thumb"
        src={fileUrl(story.attachment.url)}
        alt=""
        style={{ ...style, objectFit: "cover" }}
      />
    );
  return (
    <span className="story-thumb text" style={style}>
      <span>{story.text}</span>
    </span>
  );
}

function Ring({ user, unviewed, mine, size = 48 }: { user: User; unviewed: boolean; mine?: boolean; size?: number }) {
  return (
    <span className={`story-ring ${unviewed ? "unviewed" : "viewed"}`}>
      <Avatar name={user.display_name} color={user.avatar_color} url={user.avatar_url} size={size} />
      {mine && (
        <span className="story-add">
          <Plus size={12} strokeWidth={3} />
        </span>
      )}
    </span>
  );
}

// ------------------------------------------------------------------ list (left pane)

export function StoriesPane() {
  const { state, actions } = useApp();
  const me = state.me!;
  const [q, setQ] = useState("");
  const [composer, setComposer] = useState(false);
  const add = useAnchor();
  const photoRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    actions.loadStories().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mine = state.stories.find((g) => g.mine);
  const others = state.stories.filter(
    (g) => !g.mine && g.author.display_name.toLowerCase().includes(q.trim().toLowerCase()),
  );
  const recent = others.filter((g) => g.unviewed);
  const viewed = others.filter((g) => !g.unviewed);

  async function postPhoto(f?: File) {
    if (!f) return;
    try {
      const att = await api.upload(f);
      await api.postStory({ kind: "image", text: "", background: "dark", attachment_id: att.id });
      await actions.loadStories();
      actions.toast("Story posted");
    } catch (e) {
      actions.toast((e as Error).message);
    }
  }

  const row = (g: StoryGroup) => (
    <button
      key={g.author.id}
      className={`conv-row story-row ${state.storyOpen?.authorId === g.author.id ? "selected" : ""}`}
      onClick={() => {
        const firstUnviewed = g.stories.findIndex((s) => !s.viewed);
        actions.set({ storyOpen: { authorId: g.author.id, index: g.mine || firstUnviewed < 0 ? 0 : firstUnviewed } });
      }}
    >
      <Ring user={g.author} unviewed={g.unviewed} />
      <span className="body">
        <span className="top">
          <span className="name">{g.author.display_name}</span>
        </span>
        <span className="preview">{ago(g.latest)}</span>
      </span>
      <StoryThumb story={g.stories[g.stories.length - 1]} size={36} />
    </button>
  );

  return (
    <>
      <div className="pane-header">
        <ShowTabsButton />
        <h1>Stories</h1>
        <button
          className={`icon-btn ${add.rect ? "active" : ""}`}
          onClick={add.open}
          aria-label="Add a story"
          title="Add a story"
        >
          <Plus size={20} />
        </button>
      </div>
      <div className="pane-search">
        <div className="search">
          <Search size={16} className="lead" />
          <input placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search stories" />
        </div>
      </div>
      <div className="pane-scroll" style={{ display: "flex", flexDirection: "column" }}>
        <button
          className={`conv-row story-row ${state.storyOpen?.authorId === me.id ? "selected" : ""}`}
          onClick={(e) => (mine ? actions.set({ storyOpen: { authorId: me.id, index: 0 } }) : add.open(e))}
        >
          <Ring user={me} unviewed={false} mine={!mine} />
          <span className="body">
            <span className="top">
              <span className="name">My Stories</span>
            </span>
            <span className="preview">
              {mine ? `${mine.stories.length} ${mine.stories.length === 1 ? "story" : "stories"}` : "Tap to add"}
            </span>
          </span>
          {mine && <StoryThumb story={mine.stories[mine.stories.length - 1]} size={36} />}
        </button>
        {recent.length > 0 && <div className="list-section">Recent</div>}
        {recent.map(row)}
        {viewed.length > 0 && <div className="list-section">Viewed</div>}
        {viewed.map(row)}
        {others.length === 0 && <div className="empty-note">No recent stories to show right now.</div>}
      </div>
      <input
        ref={photoRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => (postPhoto(e.target.files?.[0]), (e.target.value = ""))}
      />
      {add.rect && (
        <Popover anchor={add.rect} onClose={add.close}>
          <MenuItem icon={<ImageIcon size={18} />} onClick={() => (add.close(), photoRef.current?.click())}>
            Photo
          </MenuItem>
          <MenuItem icon={<Type size={18} />} onClick={() => (add.close(), setComposer(true))}>
            Text story
          </MenuItem>
        </Popover>
      )}
      {composer && <TextStoryModal onClose={() => setComposer(false)} />}
    </>
  );
}

// ------------------------------------------------------------------ text story composer

function TextStoryModal({ onClose }: { onClose: () => void }) {
  const { actions } = useApp();
  const keys = Object.keys(STORY_BACKGROUNDS);
  const [bg, setBg] = useState("blue");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  async function send() {
    if (!text.trim()) return;
    setBusy(true);
    try {
      await api.postStory({ kind: "text", text, background: bg });
      await actions.loadStories();
      actions.toast("Story posted");
      onClose();
    } catch (e) {
      actions.toast((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Text story"
      onClose={onClose}
      width={380}
      footer={
        <button className="btn primary" disabled={!text.trim() || busy} onClick={send}>
          Send story
        </button>
      }
    >
      <div className="story-compose" style={{ background: STORY_BACKGROUNDS[bg] }}>
        <textarea
          autoFocus
          placeholder="Add text"
          value={text}
          maxLength={700}
          onChange={(e) => setText(e.target.value)}
          aria-label="Story text"
        />
      </div>
      <div className="story-bgs" role="radiogroup" aria-label="Background">
        {keys.map((k) => (
          <button
            key={k}
            role="radio"
            aria-checked={bg === k}
            aria-label={`Background ${k}`}
            className={`swatch small ${bg === k ? "on" : ""}`}
            style={{ background: STORY_BACKGROUNDS[k] }}
            onClick={() => setBg(k)}
          />
        ))}
      </div>
      <div className="card-note">Your story is visible to people you chat with and disappears after 24 hours.</div>
    </Modal>
  );
}

// ------------------------------------------------------------------ viewer (main pane)

export function StoryViewer() {
  const { state, actions } = useApp();
  const open = state.storyOpen!;
  const groups = state.stories;
  const gi = groups.findIndex((g) => g.author.id === open.authorId);
  const group = groups[gi];
  const story = group?.stories[open.index];
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reply, setReply] = useState("");
  const [views, setViews] = useState<{ user: User; viewed_at: string }[] | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const more = useAnchor();
  const holding = paused || !!reply || views !== null || confirmDelete || !!more.rect;

  const go = useMemo(
    () => (dir: 1 | -1) => {
      if (!group) return;
      const next = open.index + dir;
      if (next >= 0 && next < group.stories.length)
        return actions.set({ storyOpen: { authorId: group.author.id, index: next } });
      const ng = groups[gi + dir];
      if (ng) actions.set({ storyOpen: { authorId: ng.author.id, index: dir === 1 ? 0 : ng.stories.length - 1 } });
      else if (dir === 1) actions.set({ storyOpen: null });
    },
    [group, groups, gi, open.index, actions],
  );

  // Mark as viewed, reset the timer when the story changes.
  useEffect(() => {
    setProgress(0);
    setReply("");
    if (story && !group.mine && !story.viewed)
      api
        .viewStory(story.id)
        .then(() => actions.loadStories())
        .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story?.id]);

  // Auto-advance every 5 seconds unless paused.
  useEffect(() => {
    if (!story || holding) return;
    const started = Date.now() - progress * DURATION;
    const t = setInterval(() => {
      const p = (Date.now() - started) / DURATION;
      if (p >= 1) {
        clearInterval(t);
        go(1);
      } else setProgress(p);
    }, 50);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story?.id, holding, go]);

  // Keyboard: ← → to move, Esc to close.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === "INPUT") return;
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "Escape") actions.set({ storyOpen: null });
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [go, actions]);

  if (!group || !story) {
    return (
      <div className="welcome">
        <div className="placeholder-hint">This story is no longer available.</div>
      </div>
    );
  }

  return (
    <div className="story-viewer" role="dialog" aria-label={`${group.author.display_name}'s story`}>
      <button
        className="icon-btn story-close"
        onClick={() => actions.set({ storyOpen: null })}
        aria-label="Close story"
      >
        <X size={22} />
      </button>
      <button className="story-nav prev" onClick={() => go(-1)} aria-label="Previous story">
        <ChevronLeft size={28} />
      </button>
      <div className="story-stage">
        <div
          className="story-card"
          style={{ background: story.kind === "text" ? STORY_BACKGROUNDS[story.background] : "#000" }}
          onMouseDown={() => setPaused(true)}
          onMouseUp={() => setPaused(false)}
          onMouseLeave={() => setPaused(false)}
          onTouchStart={() => setPaused(true)}
          onTouchEnd={() => setPaused(false)}
        >
          <div className="story-bars">
            {group.stories.map((s, i) => (
              <span key={s.id}>
                <span style={{ width: `${i < open.index ? 100 : i === open.index ? progress * 100 : 0}%` }} />
              </span>
            ))}
          </div>
          <div className="story-head">
            <Avatar
              name={group.author.display_name}
              color={group.author.avatar_color}
              url={group.author.avatar_url}
              size={28}
            />
            <span className="who">{group.mine ? "My Story" : group.author.display_name}</span>
            <span className="when">{ago(story.created_at)}</span>
            {group.mine && (
              <button
                className="icon-btn"
                onClick={more.open}
                aria-label="Story options"
                onMouseDown={(e) => e.stopPropagation()}
              >
                <MoreHorizontal size={20} />
              </button>
            )}
          </div>
          {story.kind === "image" && story.attachment ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="story-img" src={fileUrl(story.attachment.url)} alt="Story" draggable={false} />
          ) : (
            <div className="story-text">{story.text}</div>
          )}
          {story.kind === "image" && story.text && <div className="story-caption">{story.text}</div>}
          <button className="story-tap left" onClick={() => go(-1)} aria-label="Previous" tabIndex={-1} />
          <button className="story-tap right" onClick={() => go(1)} aria-label="Next" tabIndex={-1} />
        </div>
        {group.mine ? (
          <button
            className="story-views-btn"
            onClick={async () => setViews(await api.storyViews(story.id).catch(() => []))}
          >
            <Eye size={16} /> {story.view_count ?? 0} {story.view_count === 1 ? "view" : "views"}
          </button>
        ) : (
          <form
            className="story-reply"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!reply.trim()) return;
              await actions.replyToStory(group.author.id, story.id, reply.trim());
              setReply("");
              actions.toast(`Reply sent to ${group.author.display_name}`);
            }}
          >
            <input
              placeholder="Reply"
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              aria-label="Reply to story"
            />
            {reply.trim() && (
              <button className="btn primary small" type="submit">
                Send
              </button>
            )}
          </form>
        )}
      </div>
      <button className="story-nav next" onClick={() => go(1)} aria-label="Next story">
        <ChevronRight size={28} />
      </button>
      {more.rect && (
        <Popover anchor={more.rect} onClose={more.close} align="end">
          <MenuItem icon={<Trash2 size={18} />} danger onClick={() => (more.close(), setConfirmDelete(true))}>
            Delete story
          </MenuItem>
        </Popover>
      )}
      {views && (
        <Modal title="Views" onClose={() => setViews(null)} width={360}>
          {views.length === 0 ? (
            <div className="empty-note">No views yet</div>
          ) : (
            views.map((v) => (
              <div key={v.user.id} className="list-row">
                <Avatar name={v.user.display_name} color={v.user.avatar_color} url={v.user.avatar_url} size={32} />
                <span className="grow">{v.user.display_name}</span>
                <span className="muted small">{lastSeen(v.viewed_at).replace(/^Last seen /i, "")}</span>
              </div>
            ))
          )}
        </Modal>
      )}
      {confirmDelete && (
        <Dialog
          title="Delete this story?"
          text="It will be removed for everyone who can see it."
          onClose={() => setConfirmDelete(false)}
          buttons={[
            {
              label: "Delete",
              kind: "danger",
              onClick: async () => {
                await api.deleteStory(story.id);
                setConfirmDelete(false);
                await actions.loadStories();
                actions.set({ storyOpen: group.stories.length > 1 ? { authorId: group.author.id, index: 0 } : null });
              },
            },
          ]}
        />
      )}
    </div>
  );
}
