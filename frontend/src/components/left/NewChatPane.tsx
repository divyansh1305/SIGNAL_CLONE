"use client";
// "New chat" panel and its sub-flows, laid out like Signal Desktop's left pane:
//   New chat → Find by username / Find by phone number
//   New group → Choose members → Name this group
import { useEffect, useMemo, useRef, useState } from "react";
import { AtSign, BadgeCheck, Check, ChevronLeft, CircleUserRound, Hash, Search, Users, X } from "@/components/iconset";
import { api, ApiError } from "@/lib/api";
import { DEFAULT_COUNTRY } from "@/lib/countries";
import { TIMER_OPTIONS } from "@/lib/format";
import type { Contact, User } from "@/lib/types";
import { useApp } from "@/store/AppStore";
import Avatar from "../Avatar";
import { CountryButton } from "../CountryPicker";
import { Dialog, SelectPill } from "../ui";
import { ShowTabsButton } from "./ChatListPane";

/** Contacts + server-side user search, merged and de-duplicated. */
function usePeople(query: string) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [remote, setRemote] = useState<User[]>([]);
  useEffect(() => {
    api
      .contacts()
      .then(setContacts)
      .catch(() => {});
  }, []);
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setRemote([]);
      return;
    }
    const t = setTimeout(
      () =>
        api
          .searchUsers(q)
          .then(setRemote)
          .catch(() => {}),
      200,
    );
    return () => clearTimeout(t);
  }, [query]);

  return useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^@/, "");
    const match = (u: User) =>
      !q || u.display_name.toLowerCase().includes(q) || (u.phone ?? "").includes(q) || (u.username ?? "").includes(q);
    const mine = contacts.map((c) => c.user).filter(match);
    const ids = new Set(mine.map((u) => u.id));
    return { contacts: mine, others: remote.filter((u) => !ids.has(u.id)) };
  }, [contacts, remote, query]);
}

function PaneTitle({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="pane-header centered">
      <ShowTabsButton />
      <button className="icon-btn" onClick={onBack} aria-label="Back">
        <ChevronLeft size={22} />
      </button>
      <h2>{title}</h2>
    </div>
  );
}

function SearchField({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <div className="pane-search" style={{ paddingLeft: 12 }}>
      <div className="search">
        <Search size={16} className="lead" />
        <input
          autoFocus
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={placeholder}
        />
        {value && (
          <button className="clear" onClick={() => onChange("")} aria-label="Clear">
            <X size={14} />
          </button>
        )}
      </div>
    </div>
  );
}

function PersonRow({
  user,
  onClick,
  checked,
  disabled,
  sub,
}: {
  user: User;
  onClick: () => void;
  checked?: boolean;
  disabled?: boolean;
  sub?: string;
}) {
  return (
    <button className={`list-row ${disabled ? "disabled" : ""}`} onClick={disabled ? undefined : onClick}>
      <Avatar name={user.display_name} color={user.avatar_color} url={user.avatar_url} size={36} />
      <span className="grow">
        <span>
          {user.display_name}
          {checked === undefined && <CircleUserRound size={14} className="contact-badge" aria-label="Contact" />}
        </span>
        {sub && <div className="sub">{sub}</div>}
      </span>
      {checked !== undefined && (
        <span className={`check-circle ${checked ? "on" : ""} ${disabled ? "disabled" : ""}`}>
          {checked && <Check size={13} strokeWidth={3} />}
        </span>
      )}
    </button>
  );
}

export function NewChatPane() {
  const { state, actions } = useApp();
  const [query, setQuery] = useState("");
  const people = usePeople(query);
  const me = state.me!;
  const showNote = !query || "note to self".includes(query.trim().toLowerCase());
  const digits = query.replace(/[^\d+]/g, "");

  return (
    <>
      <PaneTitle title="New chat" onBack={() => actions.set({ leftPanel: "list" })} />
      <SearchField value={query} onChange={setQuery} placeholder="Name, username, or number" />
      <div className="pane-scroll">
        {!query && (
          <>
            <button className="list-row" onClick={() => actions.set({ leftPanel: "newGroup" })}>
              <span className="round-icon">
                <Users size={18} />
              </span>
              New group
            </button>
            <button className="list-row" onClick={() => actions.set({ leftPanel: "findByUsername" })}>
              <span className="round-icon">
                <AtSign size={18} />
              </span>
              Find by username
            </button>
            <button className="list-row" onClick={() => actions.set({ leftPanel: "findByPhone" })}>
              <span className="round-icon">
                <Hash size={18} />
              </span>
              Find by phone number
            </button>
          </>
        )}
        {(people.contacts.length > 0 || showNote) && <div className="section-title">Contacts</div>}
        {people.contacts.map((u) => (
          <PersonRow key={u.id} user={u} onClick={() => actions.startDirect(u.id)} />
        ))}
        {showNote && (
          <button className="list-row" onClick={() => actions.startDirect(me.id)}>
            <Avatar name="Note to Self" size={36} kind="note" />
            <span className="grow">
              Note to Self
              <BadgeCheck size={15} className="verified" aria-label="Verified" />
            </span>
          </button>
        )}
        {people.others.length > 0 && <div className="section-title">Find by username or number</div>}
        {people.others.map((u) => (
          <PersonRow
            key={u.id}
            user={u}
            onClick={() => actions.startDirect(u.id)}
            sub={u.username ? `@${u.username}` : (u.phone ?? undefined)}
          />
        ))}
        {query && digits.length >= 7 && people.contacts.length === 0 && people.others.length === 0 && (
          <button className="list-row" onClick={() => actions.set({ leftPanel: "findByPhone" })}>
            <span className="round-icon">
              <Hash size={18} />
            </span>
            Find {digits} by phone number
          </button>
        )}
        {query && people.contacts.length === 0 && people.others.length === 0 && !showNote && digits.length < 7 && (
          <div className="empty-note">No contacts found</div>
        )}
      </div>
    </>
  );
}

/** Find by phone number / Find by username: look the person up, add as contact, open the chat. */
export function FindPane({ by }: { by: "phone" | "username" }) {
  const { actions } = useApp();
  const [country, setCountry] = useState(DEFAULT_COUNTRY);
  const [value, setValue] = useState("");
  const [notFound, setNotFound] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!value.trim()) return;
    setBusy(true);
    const display = by === "phone" ? `${country.code} ${value.trim()}` : value.trim();
    try {
      const c = await api.addContact(
        by === "phone"
          ? { phone: country.code + value.replace(/\D/g, "") }
          : { username: value.trim().replace(/^@/, "") },
      );
      await actions.startDirect(c.user.id);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) setNotFound(display);
      else actions.toast(err instanceof ApiError ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, position: "relative" }}
    >
      <PaneTitle
        title={by === "phone" ? "Find by phone number" : "Find by username"}
        onBack={() => actions.set({ leftPanel: "newChat" })}
      />
      <div className="pane-body">
        {by === "phone" && <CountryButton country={country} onChange={setCountry} />}
        <input
          className="field"
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={by === "phone" ? "Phone number" : "Username"}
          inputMode={by === "phone" ? "tel" : "text"}
          aria-label={by === "phone" ? "Phone number" : "Username"}
        />
        {by === "username" && (
          <div style={{ fontSize: 13 }}>Enter a username followed by a dot and its set of numbers.</div>
        )}
      </div>
      <div className="pane-footer">
        <button className="btn primary" disabled={!value.trim() || busy}>
          {busy ? "…" : "Next"}
        </button>
      </div>
      {notFound && (
        <Dialog
          text={
            by === "phone"
              ? `${notFound} is not a Signal user.`
              : `${notFound} is not a Signal user. Please check the username and try again.`
          }
          onClose={() => setNotFound(null)}
          buttons={[{ label: "OK", onClick: () => {} }]}
        />
      )}
    </form>
  );
}

export function NewGroupPane() {
  const { actions } = useApp();
  const [step, setStep] = useState<1 | 2>(1);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<User[]>([]);
  const [name, setName] = useState("");
  const [timer, setTimer] = useState(0);
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const people = usePeople(query);
  const toggle = (u: User) =>
    setPicked((p) => (p.some((x) => x.id === u.id) ? p.filter((x) => x.id !== u.id) : [...p, u]));

  async function create() {
    setBusy(true);
    try {
      await actions.createGroup({
        name: name.trim(),
        member_ids: picked.map((u) => u.id),
        avatar_url: photo,
        disappearing_seconds: timer,
      });
    } catch (e) {
      actions.toast((e as Error).message);
      setBusy(false);
    }
  }

  async function pickPhoto(f?: File) {
    if (!f) return;
    try {
      setPhoto((await api.upload(f)).url);
    } catch (e) {
      actions.toast((e as Error).message);
    }
  }

  if (step === 2) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) create();
        }}
        style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, position: "relative" }}
      >
        <PaneTitle title="Name this group" onBack={() => setStep(1)} />
        <div className="pane-scroll">
          <div style={{ display: "flex", justifyContent: "center", padding: "8px 0 20px" }}>
            <Avatar
              name={name || "Group"}
              size={80}
              kind="group"
              url={photo}
              onCamera={() => fileRef.current?.click()}
            />
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => pickPhoto(e.target.files?.[0])} />
          </div>
          <input
            className="field tall"
            autoFocus
            placeholder="Group name (required)"
            value={name}
            maxLength={32}
            onChange={(e) => setName(e.target.value)}
            aria-label="Group name"
          />
          <div className="list-row" style={{ padding: "16px 0 8px", justifyContent: "space-between" }}>
            <span>Disappearing messages</span>
            <SelectPill
              label="Disappearing messages"
              value={timer}
              onChange={setTimer}
              options={TIMER_OPTIONS.map((o) => ({ value: o.seconds, label: o.label }))}
            />
          </div>
          <div className="section-title">Members</div>
          {picked.map((u) => (
            <PersonRow key={u.id} user={u} onClick={() => {}} />
          ))}
          {picked.length === 0 && <div className="empty-note">No members yet — you can add people later.</div>}
        </div>
        <div className="pane-footer">
          <button className="btn primary" disabled={!name.trim() || busy}>
            Create
          </button>
        </div>
      </form>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, position: "relative" }}>
      <PaneTitle title="Choose members" onBack={() => actions.set({ leftPanel: "newChat" })} />
      <SearchField value={query} onChange={setQuery} placeholder="Name, username, or number" />
      {picked.length > 0 && (
        <div className="chips">
          {picked.map((u) => (
            <span key={u.id} className="chip">
              <Avatar name={u.display_name} color={u.avatar_color} url={u.avatar_url} size={20} />
              {u.display_name}
              <button onClick={() => toggle(u)} aria-label={`Remove ${u.display_name}`}>
                <X size={13} />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="pane-scroll" style={{ paddingBottom: 72 }}>
        {people.contacts.length > 0 && <div className="section-title">Contacts</div>}
        {people.contacts.map((u) => (
          <PersonRow key={u.id} user={u} checked={picked.some((p) => p.id === u.id)} onClick={() => toggle(u)} />
        ))}
        {people.others.length > 0 && <div className="section-title">Find by username or number</div>}
        {people.others.map((u) => (
          <PersonRow key={u.id} user={u} checked={picked.some((p) => p.id === u.id)} onClick={() => toggle(u)} />
        ))}
        {query && !people.contacts.length && !people.others.length && (
          <div className="empty-note">No contacts found</div>
        )}
      </div>
      <div className="pane-footer">
        <button className="btn primary" onClick={() => setStep(2)}>
          {picked.length ? "Next" : "Skip"}
        </button>
      </div>
    </div>
  );
}
