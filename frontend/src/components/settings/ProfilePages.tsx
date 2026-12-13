"use client";
// Profile pages: profile overview, name, about (with presets), username.
import { useRef, useState } from "react";
import { AtSign, MoreHorizontal, Pencil, Smile, UserRound, X } from "@/components/iconset";
import { api } from "@/lib/api";
import { useApp } from "@/store/AppStore";
import Avatar, { AVATAR_COLORS } from "../Avatar";
import { Dialog, MenuItem, Modal, Popover, useAnchor } from "../ui";
import { Top, type Page } from "./shared";

export const ABOUT_PRESETS = [
  { emoji: "👋", text: "Speak Freely" },
  { emoji: "🤐", text: "Encrypted" },
  { emoji: "🙏", text: "Free to chat" },
  { emoji: "☕", text: "Coffee lover" },
  { emoji: "📵", text: "Taking a break" },
];

// ------------------------------------------------------------------ profile pages

export function ProfilePage({ go }: { go: (p: Page) => void }) {
  const { state, actions } = useApp();
  const me = state.me!;
  const photo = useAnchor();
  const uname = useAnchor();
  const [colors, setColors] = useState(false);
  const [confirmDeleteUsername, setConfirmDeleteUsername] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function upload(f?: File) {
    if (!f) return;
    try {
      const a = await api.upload(f);
      await actions.updateProfile({ avatar_url: a.url });
    } catch (e) {
      actions.toast((e as Error).message);
    }
  }

  return (
    <>
      <Top title="Profile" />
      <div className="page">
        <div className="page-inner">
          <div className="profile-hero" style={{ paddingTop: 4 }}>
            <Avatar name={me.display_name} color={me.avatar_color} url={me.avatar_url} size={80} />
            <button className="edit-photo" onClick={photo.open}>
              Edit photo
            </button>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
          </div>
          {photo.rect && (
            <Popover anchor={photo.rect} onClose={photo.close} align="center">
              <MenuItem onClick={() => (photo.close(), fileRef.current?.click())}>Upload photo</MenuItem>
              <MenuItem onClick={() => (photo.close(), setColors(true))}>Choose avatar colour</MenuItem>
              {me.avatar_url && (
                <MenuItem onClick={() => (photo.close(), actions.updateProfile({ avatar_url: null }))}>
                  Remove photo
                </MenuItem>
              )}
            </Popover>
          )}
          <div className="card">
            <button className="row" onClick={() => go("name")}>
              <span className="ico">
                <UserRound size={18} />
              </span>
              <span className="grow">{me.display_name}</span>
            </button>
            <button className="row" onClick={() => go("about")}>
              <span className="ico">
                <Pencil size={18} />
              </span>
              <span className="grow">{me.about || "About"}</span>
            </button>
          </div>
          <div className="card-note">
            Your profile and changes to it will be visible to people you message, contacts and groups.
          </div>
          <div className="card" style={{ marginTop: 12 }}>
            <div className="row">
              <span className="ico">
                <AtSign size={18} />
              </span>
              <button className="grow" style={{ textAlign: "left" }} onClick={() => go("username")}>
                {me.username || "Username"}
              </button>
              <button className="icon-btn" onClick={uname.open} aria-label="Username options">
                <MoreHorizontal size={18} />
              </button>
            </div>
          </div>
          <div className="card-note">
            People can now message you using your optional username so you don’t have to give out your phone number.
          </div>
          {uname.rect && (
            <Popover anchor={uname.rect} onClose={uname.close} align="end">
              <MenuItem onClick={() => (uname.close(), go("username"))}>Edit username</MenuItem>
              {me.username && (
                <MenuItem
                  onClick={() => {
                    navigator.clipboard?.writeText(me.username!);
                    uname.close();
                    actions.toast("Username copied");
                  }}
                >
                  Copy username
                </MenuItem>
              )}
              {me.username && (
                <MenuItem danger onClick={() => (uname.close(), setConfirmDeleteUsername(true))}>
                  Delete
                </MenuItem>
              )}
            </Popover>
          )}
        </div>
      </div>
      {colors && (
        <Modal title="Avatar colour" onClose={() => setColors(false)} width={360}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(4, 1fr)",
              gap: 12,
              justifyItems: "center",
              padding: "8px 0 12px",
            }}
          >
            {Object.entries(AVATAR_COLORS).map(([k, v]) => (
              <button
                key={k}
                onClick={() => {
                  actions.updateProfile({ avatar_color: k, avatar_url: null });
                  setColors(false);
                }}
                aria-label={`Colour ${k}`}
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: "50%",
                  background: v.bg,
                  color: v.fg,
                  fontWeight: 500,
                  outline: me.avatar_color === k && !me.avatar_url ? "2px solid var(--accent)" : "none",
                  outlineOffset: 2,
                }}
              >
                {me.display_name.slice(0, 1).toUpperCase()}
              </button>
            ))}
          </div>
        </Modal>
      )}
      {confirmDeleteUsername && (
        <Dialog
          text="Delete your username? People who don’t have your number won’t be able to find you."
          onClose={() => setConfirmDeleteUsername(false)}
          buttons={[{ label: "Delete", kind: "danger", onClick: () => actions.updateProfile({ username: null }) }]}
        />
      )}
    </>
  );
}

export function NamePage({ go }: { go: (p: Page) => void }) {
  const { state, actions } = useApp();
  const [first0, ...rest] = state.me!.display_name.split(" ");
  const [first, setFirst] = useState(first0);
  const [last, setLast] = useState(rest.join(" "));
  const save = () =>
    actions
      .updateProfile({ display_name: `${first.trim()} ${last.trim()}`.trim() })
      .then(() => go("profile"))
      .catch((e) => actions.toast(e.message));
  return (
    <>
      <Top title="Your Name" onBack={() => go("profile")} />
      <div className="page">
        <div className="page-inner" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {[
            [first, setFirst, "First name (required)"],
            [last, setLast, "Last name (optional)"],
          ].map(([v, set, ph], i) => (
            <div className="field-wrap" key={i}>
              <input
                className="field tall"
                value={v as string}
                autoFocus={i === 0}
                placeholder={ph as string}
                maxLength={26}
                onChange={(e) => (set as (s: string) => void)(e.target.value)}
              />
              {v && (
                <button className="clear" onClick={() => (set as (s: string) => void)("")} aria-label="Clear">
                  <X size={14} />
                </button>
              )}
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
            <button className="btn" onClick={() => go("profile")}>
              Cancel
            </button>
            <button className="btn primary" disabled={!first.trim()} onClick={save}>
              Save
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

export function AboutPage({ go }: { go: (p: Page) => void }) {
  const { state, actions } = useApp();
  const [about, setAbout] = useState(state.me!.about);
  const save = () =>
    actions
      .updateProfile({ about })
      .then(() => go("profile"))
      .catch((e) => actions.toast(e.message));
  return (
    <>
      <Top title="About" onBack={() => go("profile")} />
      <div className="page">
        <div className="page-inner" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="field-wrap">
            <Smile size={18} style={{ position: "absolute", left: 10, color: "var(--text-2)" }} />
            <input
              className="field tall"
              style={{ paddingLeft: 36 }}
              autoFocus
              value={about}
              maxLength={140}
              placeholder="Write something about yourself…"
              onChange={(e) => setAbout(e.target.value)}
            />
            {about && (
              <button className="clear" onClick={() => setAbout("")} aria-label="Clear">
                <X size={14} />
              </button>
            )}
          </div>
          <div className="card">
            {ABOUT_PRESETS.map((p) => (
              <button key={p.text} className="row" onClick={() => setAbout(`${p.emoji} ${p.text}`)}>
                <span style={{ fontSize: 20 }}>{p.emoji}</span>
                {p.text}
              </button>
            ))}
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button className="btn" onClick={() => go("profile")}>
              Cancel
            </button>
            <button className="btn primary" onClick={save}>
              Save
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

export function UsernamePage({ go }: { go: (p: Page) => void }) {
  const { state, actions } = useApp();
  const current = state.me!.username ?? "";
  const [nick, setNick] = useState(current.split(".")[0] ?? "");
  const [digits, setDigits] = useState(current.split(".")[1] ?? String(Math.floor(Math.random() * 90) + 10));
  const [error, setError] = useState("");
  const save = async () => {
    setError("");
    try {
      await actions.updateProfile({ username: `${nick.trim().toLowerCase()}.${digits}` });
      go("profile");
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <>
      <Top title="Username" onBack={() => go("profile")} />
      <div className="page">
        <div className="page-inner" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="field-wrap">
            <input
              className="field tall"
              autoFocus
              value={nick}
              onChange={(e) => setNick(e.target.value.replace(/[^a-zA-Z0-9_]/g, ""))}
              placeholder="Username"
              maxLength={32}
              style={{ paddingRight: 70 }}
            />
            <input
              value={`.${digits}`}
              onChange={(e) => setDigits(e.target.value.replace(/\D/g, "").slice(0, 9))}
              aria-label="Username numbers"
              style={{
                position: "absolute",
                right: 8,
                width: 56,
                border: "none",
                background: "transparent",
                color: "var(--text-2)",
                textAlign: "right",
                outline: "none",
              }}
            />
          </div>
          <div className="form-error">{error}</div>
          <div className="card-note">
            Usernames are always paired with a set of numbers. Your username isn’t shown in chats unless you share it.
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button className="btn" onClick={() => go("profile")}>
              Cancel
            </button>
            <button className="btn primary" disabled={nick.trim().length < 3 || digits.length < 2} onClick={save}>
              Done
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ section pages
