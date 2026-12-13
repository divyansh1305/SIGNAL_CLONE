"use client";
// "Chat settings" / "Group settings" panel and its dialogs, following Signal Desktop's layout:
// avatar · name › · Video/Audio/Mute/Search · card(Disappearing, Nickname, Chat color, Notifications,
// Safety number) · groups in common / members · group link, permissions · Block / Leave / End.
import { useEffect, useRef, useState } from "react";
import {
  Ban,
  Bell,
  BellOff,
  CircleAlert,
  CircleUserRound,
  CircleX,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  Link2,
  LogOut,
  MessageCircle,
  MoreHorizontal,
  Palette,
  Pencil,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  Tag,
  TimerOff,
  Timer,
  UserRoundMinus,
  Users,
  Video,
} from "@/components/iconset";
import { api } from "@/lib/api";
import { TIMER_OPTIONS, TIMER_UNITS, timerLabel } from "@/lib/format";
import type { Contact, Conversation, Member } from "@/lib/types";
import { useApp } from "@/store/AppStore";
import Avatar from "../Avatar";
import { avatarKind } from "../left/ConversationListItem";
import { Dialog, Modal, Popover, SelectPill, useAnchor } from "../ui";
import { MuteMenuItems } from "./ConversationView";

const soonMsg = (what: string) => `${what} is coming soon`;

export function CustomTimerModal({ conv, onClose }: { conv: Conversation; onClose: () => void }) {
  const { actions } = useApp();
  const [value, setValue] = useState(1);
  const [unit, setUnit] = useState(3600);
  const max = TIMER_UNITS.find((u) => u.seconds === unit)?.max ?? 59;
  const save = () =>
    actions
      .updateConversation(conv.id, { disappearing_seconds: Math.min(value, max) * unit })
      .then(onClose)
      .catch((e) => actions.toast(e.message));
  return (
    <Modal
      title="Custom time"
      onClose={onClose}
      width={360}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={save}>
            Set
          </button>
        </>
      }
    >
      <div style={{ display: "flex", gap: 10, justifyContent: "center", padding: "12px 0" }}>
        <input
          className="field"
          type="number"
          min={1}
          max={max}
          value={value}
          onChange={(e) => setValue(Math.max(1, Number(e.target.value)))}
          style={{ width: 90 }}
          aria-label="Amount"
        />
        <SelectPill
          label="Unit"
          value={unit}
          onChange={setUnit}
          options={TIMER_UNITS.map((u) => ({ value: u.seconds, label: u.label }))}
        />
      </div>
    </Modal>
  );
}

export function LeaveGroupDialog({ conv, onClose }: { conv: Conversation; onClose: () => void }) {
  const { state, actions } = useApp();
  const admins = conv.members.filter((m) => m.role === "admin");
  const onlyAdmin = conv.my_role === "admin" && admins.length === 1 && conv.members.length > 1;
  return (
    <Dialog
      title="Leave group?"
      text={
        onlyAdmin
          ? "Before you leave, another member will be made an admin so the group keeps someone who can manage it."
          : "You will no longer be able to send or receive messages in this group."
      }
      onClose={onClose}
      buttons={[
        {
          label: "Leave",
          kind: "danger",
          onClick: () =>
            api
              .removeMember(conv.id, state.me!.id)
              .then(() => actions.set({ activeId: null, panel: null }))
              .catch((e) => actions.toast(e.message)),
        },
      ]}
    />
  );
}

function NicknameModal({ conv, onClose }: { conv: Conversation; onClose: () => void }) {
  const { actions } = useApp();
  const u = conv.other_user!;
  const [nick, setNick] = useState(u.nickname ?? "");
  const save = async () => {
    await api.addContact({ user_id: u.id, nickname: nick.trim() });
    await actions.reloadConversation(conv.id);
    onClose();
  };
  return (
    <Modal
      title="Nickname"
      onClose={onClose}
      width={400}
      footer={
        <>
          {u.nickname && (
            <button
              className="btn destructive"
              onClick={async () => {
                await api.addContact({ user_id: u.id, nickname: "" });
                await actions.reloadConversation(conv.id);
                onClose();
              }}
              style={{ marginRight: "auto" }}
            >
              Delete
            </button>
          )}
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={save}>
            Save
          </button>
        </>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
        <Avatar name={u.profile_name} color={u.avatar_color} url={u.avatar_url} size={64} />
        <p className="muted" style={{ textAlign: "center", fontSize: 13, margin: "4px 0 8px" }}>
          Nicknames are only visible to you. They replace {u.profile_name}’s profile name in your chats.
        </p>
        <input
          className="field"
          autoFocus
          placeholder="Nickname"
          value={nick}
          onChange={(e) => setNick(e.target.value)}
          maxLength={64}
        />
      </div>
    </Modal>
  );
}

/** Mock safety number: derived from both user ids so it is stable for a pair. */
function SafetyNumberModal({ conv, onClose }: { conv: Conversation; onClose: () => void }) {
  const { state } = useApp();
  const a = Math.min(state.me!.id, conv.other_user!.id);
  const b = Math.max(state.me!.id, conv.other_user!.id);
  const groups = Array.from({ length: 12 }, (_, i) => String(((a * 7919 + b * 104729 + i * 15485863) % 90000) + 10000));
  return (
    <Modal title="Safety number" onClose={onClose} width={420}>
      <p className="muted" style={{ fontSize: 13, textAlign: "center", marginTop: 0 }}>
        Compare these numbers with {conv.name} to check your chat is end-to-end encrypted. (Simulated in this demo.)
      </p>
      <div className="safety-grid">
        {groups.map((g, i) => (
          <span key={i}>{g}</span>
        ))}
      </div>
    </Modal>
  );
}

function AddMembersModal({ conv, onClose }: { conv: Conversation; onClose: () => void }) {
  const { actions } = useApp();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [picked, setPicked] = useState<number[]>([]);
  const [q, setQ] = useState("");
  useEffect(() => {
    api
      .contacts()
      .then(setContacts)
      .catch(() => {});
  }, []);
  const existing = new Set(conv.members.map((m) => m.id));
  const list = contacts.filter((c) => !q || c.user.display_name.toLowerCase().includes(q.toLowerCase()));
  const update = async () => {
    try {
      await api.addMembers(conv.id, picked);
      await actions.reloadConversation(conv.id);
      onClose();
    } catch (e) {
      actions.toast((e as Error).message);
    }
  };
  return (
    <Modal
      title="Add members"
      onClose={onClose}
      width={420}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!picked.length} onClick={update}>
            Update
          </button>
        </>
      }
    >
      <div className="search" style={{ marginBottom: 8 }}>
        <Search size={16} className="lead" />
        <input
          autoFocus
          placeholder="Name, username, or number"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ height: 32 }}
        />
      </div>
      <div style={{ maxHeight: 360, overflowY: "auto" }}>
        {list.map((c) => {
          const member = existing.has(c.user.id);
          const on = member || picked.includes(c.user.id);
          return (
            <button
              key={c.id}
              className={`list-row ${member ? "disabled" : ""}`}
              onClick={() =>
                !member &&
                setPicked((p) => (p.includes(c.user.id) ? p.filter((x) => x !== c.user.id) : [...p, c.user.id]))
              }
            >
              <Avatar name={c.user.display_name} color={c.user.avatar_color} url={c.user.avatar_url} size={36} />
              <span className="grow">
                {c.user.display_name}
                {member && <div className="sub">Already a member</div>}
              </span>
              <span className={`check-circle ${on ? "on" : ""} ${member ? "disabled" : ""}`}>
                {on && (
                  <svg width="12" height="12" viewBox="0 0 12 12">
                    <path d="M2.5 6.2 5 8.6l4.5-5" stroke="#fff" strokeWidth="1.8" fill="none" />
                  </svg>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

/** Popup when you click a member in group settings. */
function MemberModal({ conv, member, onClose }: { conv: Conversation; member: Member; onClose: () => void }) {
  const { actions } = useApp();
  const isAdmin = conv.my_role === "admin";
  const [confirm, setConfirm] = useState<null | "remove" | "admin">(null);
  const soon = (what: string) => actions.toast(soonMsg(what));
  return (
    <>
      <Modal onClose={onClose} width={360}>
        <div className="profile-hero" style={{ paddingTop: 0 }}>
          <Avatar name={member.display_name} color={member.avatar_color} url={member.avatar_url} size={80} />
          <div className="name" style={{ fontSize: 20 }}>
            {member.display_name} <ChevronRight size={18} />
          </div>
          {member.about && <div className="sub">{member.about}</div>}
        </div>
        <div className="round-actions" style={{ marginTop: 0 }}>
          <button onClick={() => (onClose(), actions.startDirect(member.id))}>
            <span className="circle">
              <MessageCircle size={18} />
            </span>
            Message
          </button>
          <button onClick={() => soon("Video calling")}>
            <span className="circle">
              <Video size={18} />
            </span>
            Video
          </button>
          <button onClick={() => soon("Voice calling")}>
            <span className="circle">
              <Phone size={18} />
            </span>
            Voice
          </button>
        </div>
        <div>
          <button
            className="row"
            onClick={() => (
              onClose(),
              actions.startDirect(member.id).then(() => actions.set({ panel: { kind: "settings" } }))
            )}
          >
            <span className="ico">
              <Pencil size={18} />
            </span>
            Nickname
          </button>
          <button className="row" onClick={() => soon("Viewing safety numbers from here")}>
            <span className="ico">
              <ShieldCheck size={18} />
            </span>
            View safety number
          </button>
          {isAdmin && (
            <>
              <button className="row" onClick={() => setConfirm("admin")}>
                <span className="ico">
                  <KeyRound size={18} />
                </span>
                {member.role === "admin" ? "Remove as admin" : "Make admin"}
              </button>
              <button className="row" onClick={() => setConfirm("remove")}>
                <span className="ico">
                  <UserRoundMinus size={18} />
                </span>
                Remove from group
              </button>
            </>
          )}
        </div>
      </Modal>
      {confirm === "remove" && (
        <Dialog
          text={`Remove ${member.display_name} from “${conv.name}”?`}
          onClose={() => setConfirm(null)}
          buttons={[
            {
              label: "Remove",
              kind: "danger",
              onClick: () =>
                api
                  .removeMember(conv.id, member.id)
                  .then(() => actions.reloadConversation(conv.id))
                  .then(onClose)
                  .catch((e) => actions.toast(e.message)),
            },
          ]}
        />
      )}
      {confirm === "admin" && (
        <Dialog
          text={
            member.role === "admin"
              ? `Remove ${member.display_name} as group admin?`
              : `${member.display_name} will be able to edit this group and its members.`
          }
          onClose={() => setConfirm(null)}
          buttons={[
            {
              label: member.role === "admin" ? "Remove" : "Make admin",
              onClick: () =>
                api
                  .setRole(conv.id, member.id, member.role === "admin" ? "member" : "admin")
                  .then(() => actions.reloadConversation(conv.id))
                  .then(onClose)
                  .catch((e) => actions.toast(e.message)),
            },
          ]}
        />
      )}
    </>
  );
}

function EditGroupModal({ conv, onClose }: { conv: Conversation; onClose: () => void }) {
  const { actions } = useApp();
  const [name, setName] = useState(conv.name);
  const [description, setDescription] = useState(conv.description);
  const [photo, setPhoto] = useState(conv.avatar_url);
  const fileRef = useRef<HTMLInputElement>(null);
  const save = () =>
    actions
      .updateConversation(conv.id, { name, description, avatar_url: photo })
      .then(onClose)
      .catch((e) => actions.toast(e.message));
  return (
    <Modal
      title="Edit group"
      onClose={onClose}
      width={420}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!name.trim()} onClick={save}>
            Save
          </button>
        </>
      }
    >
      <div style={{ display: "flex", justifyContent: "center", margin: "4px 0 16px" }}>
        <Avatar name={name} size={80} kind="group" url={photo} onCamera={() => fileRef.current?.click()} />
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) setPhoto((await api.upload(f)).url);
          }}
        />
      </div>
      <input
        className="field tall"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Group name (required)"
        maxLength={32}
        autoFocus
      />
      <textarea
        className="field"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Group description"
        maxLength={480}
        rows={3}
        style={{ marginTop: 10 }}
      />
    </Modal>
  );
}

function AddToGroupModal({ conv, onClose }: { conv: Conversation; onClose: () => void }) {
  const { state, actions } = useApp();
  const userId = conv.other_user!.id;
  const groups = Object.values(state.conversations).filter((c) => c.type === "group" && !c.ended && c.my_role);
  return (
    <Modal title="Add to a group" onClose={onClose} width={400}>
      {groups.length === 0 && <div className="empty-note">You aren’t in any groups yet.</div>}
      {groups.map((g) => {
        const already = g.members.some((m) => m.id === userId);
        return (
          <button
            key={g.id}
            className={`list-row ${already ? "disabled" : ""}`}
            onClick={async () => {
              if (already) return;
              try {
                await api.addMembers(g.id, [userId]);
                actions.toast(`${conv.name} added to “${g.name}”`);
                await actions.reloadConversation(conv.id);
                onClose();
              } catch (e) {
                actions.toast((e as Error).message);
              }
            }}
          >
            <Avatar name={g.name} size={36} kind="group" url={g.avatar_url} />
            <span className="grow">
              {g.name}
              <div className="sub">{already ? "Already a member" : `${g.members.length} members`}</div>
            </span>
          </button>
        );
      })}
    </Modal>
  );
}

export default function ChatSettings({ conv }: { conv: Conversation }) {
  const { state, actions } = useApp();
  const me = state.me!;
  const isGroup = conv.type === "group";
  const isNote = conv.type === "note";
  const isAdmin = conv.my_role === "admin";
  const canEdit = isGroup && (conv.permissions.edit_info === "all" || isAdmin) && !conv.ended;
  const canAdd = isGroup && (conv.permissions.add_members === "all" || isAdmin) && !conv.ended;
  const [modal, setModal] = useState<
    null | "nickname" | "safety" | "add" | "edit" | "timer" | "leave" | "end" | "block" | "addToGroup"
  >(null);
  const [member, setMember] = useState<Member | null>(null);
  const [memberQuery, setMemberQuery] = useState<string | null>(null);
  const mute = useAnchor();
  const back = () => actions.set({ panel: null });
  const soon = (what: string) => actions.toast(soonMsg(what));

  const members = [...conv.members]
    .sort((a, b) =>
      a.id === me.id
        ? -1
        : b.id === me.id
          ? 1
          : a.role !== b.role
            ? a.role === "admin"
              ? -1
              : 1
            : a.display_name.localeCompare(b.display_name),
    )
    .filter((m) => !memberQuery || m.display_name.toLowerCase().includes(memberQuery.toLowerCase()));
  const other = conv.other_user;

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      <div className="page-top">
        <button className="icon-btn" onClick={back} aria-label="Go back">
          <ChevronLeft size={22} />
        </button>
      </div>
      <div className="page">
        <div className="page-inner">
          <div className="profile-hero" style={{ paddingTop: 0 }}>
            <Avatar
              name={conv.name}
              color={conv.avatar_color}
              url={conv.avatar_url}
              size={80}
              kind={avatarKind(conv)}
            />
            <button
              className="name"
              onClick={() => canEdit && setModal("edit")}
              style={{ cursor: canEdit ? "pointer" : "default" }}
            >
              {conv.name}
              {conv.type === "direct" && <CircleUserRound size={18} className="muted" />}
              <ChevronRight size={18} className="muted" />
            </button>
            {isGroup ? (
              <button className="sub" onClick={() => canEdit && setModal("edit")}>
                {conv.description || (canEdit ? "Add group description…" : "")}
              </button>
            ) : (
              other && <>{other.about && <div className="sub">{other.about}</div>}</>
            )}
          </div>

          {!isNote && (
            <div className="round-actions">
              <button onClick={() => soon("Video calling")}>
                <span className="circle">
                  <Video size={18} />
                </span>
                Video
              </button>
              {!isGroup && (
                <button onClick={() => soon("Voice calling")}>
                  <span className="circle">
                    <Phone size={18} />
                  </span>
                  Audio
                </button>
              )}
              <button onClick={mute.open}>
                <span className="circle">{conv.muted ? <BellOff size={18} /> : <Bell size={18} />}</span>
                {conv.muted ? "Muted" : "Mute"}
              </button>
              <button
                onClick={() =>
                  actions.set({ panel: null, searchScope: conv.id, leftPanel: "list", searchFocusTick: Date.now() })
                }
              >
                <span className="circle">
                  <Search size={18} />
                </span>
                Search
              </button>
            </div>
          )}
          {mute.rect && (
            <Popover anchor={mute.rect} onClose={mute.close} align="center">
              <MuteMenuItems conv={conv} close={mute.close} />
            </Popover>
          )}

          <div className="cards">
            <div className="card">
              {!isNote && (
                <div className={`row ${isGroup && !canEdit ? "disabled" : ""}`}>
                  <span className="ico">
                    {conv.disappearing_seconds ? <Timer size={18} /> : <TimerOff size={18} />}
                  </span>
                  <span className="grow">
                    <div className="label">Disappearing messages</div>
                    <div className="desc">
                      When enabled, messages sent and received in this {isGroup ? "group" : "1:1 chat"} will disappear
                      after they have been seen.
                    </div>
                  </span>
                  <SelectPill
                    label="Disappearing messages"
                    value={
                      TIMER_OPTIONS.some((o) => o.seconds === conv.disappearing_seconds)
                        ? conv.disappearing_seconds
                        : -2
                    }
                    onChange={(v) =>
                      v === -1
                        ? setModal("timer")
                        : actions
                            .updateConversation(conv.id, { disappearing_seconds: v })
                            .catch((e) => actions.toast(e.message))
                    }
                    options={[
                      ...TIMER_OPTIONS.map((o) => ({ value: o.seconds, label: o.label })),
                      ...(TIMER_OPTIONS.some((o) => o.seconds === conv.disappearing_seconds)
                        ? []
                        : [{ value: -2, label: timerLabel(conv.disappearing_seconds) }]),
                      { value: -1, label: "Custom time…" },
                    ]}
                  />
                </div>
              )}
              {conv.type === "direct" && (
                <button className="row" onClick={() => setModal("nickname")}>
                  <span className="ico">
                    <Pencil size={18} />
                  </span>
                  <span className="grow">Nickname</span>
                  {other?.nickname ? (
                    <span className="value">{other.nickname}</span>
                  ) : (
                    <MoreHorizontal size={18} className="muted" />
                  )}
                </button>
              )}
              <button className="row" onClick={() => soon("Changing chat colors")}>
                <span className="ico">
                  <Palette size={18} />
                </span>
                <span className="grow">Chat color</span>
                <span className="color-dot" />
              </button>
              {!isNote && (
                <button className="row" onClick={mute.open}>
                  <span className="ico">
                    <Bell size={18} />
                  </span>
                  <span className="grow">Notifications</span>
                  {conv.muted && <span className="value">Muted</span>}
                </button>
              )}
              {conv.type === "direct" && (
                <button className="row" onClick={() => setModal("safety")}>
                  <span className="ico">
                    <ShieldCheck size={18} />
                  </span>
                  <span className="grow">View Safety Number</span>
                </button>
              )}
            </div>

            {conv.type === "direct" && (
              <>
                <div className="card-title">
                  {conv.groups_in_common.length === 0
                    ? "No groups in common"
                    : `${conv.groups_in_common.length} group${conv.groups_in_common.length === 1 ? "" : "s"} in common`}
                </div>
                <div className="card">
                  <button className="row" onClick={() => setModal("addToGroup")}>
                    <span
                      className="round-icon"
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: "50%",
                        background: "var(--btn)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Plus size={18} />
                    </span>
                    <span className="grow">Add to a group</span>
                  </button>
                  {conv.groups_in_common.map((g) => (
                    <button key={g.id} className="row" onClick={() => actions.openConversation(g.id)}>
                      <Avatar name={g.name} size={32} kind="group" url={g.avatar_url} />
                      <span className="grow">{g.name}</span>
                    </button>
                  ))}
                </div>
              </>
            )}

            {isGroup && (
              <>
                <div className="card-title">
                  <span>
                    {conv.members.length} member{conv.members.length === 1 ? "" : "s"}
                  </span>
                  <button
                    className="icon-btn"
                    aria-label="Search members"
                    onClick={() => setMemberQuery(memberQuery === null ? "" : null)}
                  >
                    <Search size={18} />
                  </button>
                </div>
                {memberQuery !== null && (
                  <div className="search" style={{ marginBottom: 8 }}>
                    <Search size={16} className="lead" />
                    <input
                      autoFocus
                      placeholder="Search members"
                      value={memberQuery}
                      onChange={(e) => setMemberQuery(e.target.value)}
                    />
                  </div>
                )}
                <div className="card">
                  {canAdd && (
                    <button className="row" onClick={() => setModal("add")}>
                      <span
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: "50%",
                          background: "var(--btn)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Plus size={18} />
                      </span>
                      <span className="grow">Add members</span>
                    </button>
                  )}
                  {members.map((m) => (
                    <button key={m.id} className="row" onClick={() => m.id !== me.id && setMember(m)}>
                      <Avatar
                        name={m.display_name}
                        color={m.avatar_color}
                        url={m.avatar_url}
                        size={32}
                        online={m.id !== me.id && m.online}
                      />
                      <span className="grow">
                        {m.id === me.id ? "You" : m.display_name}
                        {m.id !== me.id && <CircleUserRound size={13} className="contact-badge" />}
                        {m.id === me.id && <div className="desc">{me.about || ""}</div>}
                      </span>
                      {m.role === "admin" && <span className="value">Admin</span>}
                    </button>
                  ))}
                </div>
                <div className="card">
                  {isAdmin && (
                    <button className="row" onClick={() => actions.set({ panel: { kind: "grouplink" } })}>
                      <span className="ico">
                        <Link2 size={18} />
                      </span>
                      <span className="grow">Group link</span>
                      <span className="value">{conv.group_link?.enabled ? "On" : "Off"}</span>
                    </button>
                  )}
                  <button className="row" onClick={() => soon("Member labels")}>
                    <span className="ico">
                      <Tag size={18} />
                    </span>
                    <span className="grow">Member label</span>
                  </button>
                  {isAdmin && (
                    <button className="row" onClick={() => actions.set({ panel: { kind: "requests" } })}>
                      <span className="ico">
                        <Users size={18} />
                      </span>
                      <span className="grow">Requests &amp; Invites</span>
                      <span className="value">{conv.group_link?.requests.length ?? 0}</span>
                    </button>
                  )}
                  {isAdmin && (
                    <button className="row" onClick={() => actions.set({ panel: { kind: "permissions" } })}>
                      <span className="ico">
                        <KeyRound size={18} />
                      </span>
                      <span className="grow">Permissions</span>
                    </button>
                  )}
                </div>
              </>
            )}

            {!isNote && (
              <div className="card">
                {isGroup ? (
                  <>
                    <button
                      className={`row danger ${!conv.my_role ? "disabled" : ""}`}
                      onClick={() => setModal("leave")}
                    >
                      <span className="ico">
                        <LogOut size={18} />
                      </span>
                      Leave group
                    </button>
                    <button className="row danger" onClick={() => soon("Blocking groups")}>
                      <span className="ico">
                        <Ban size={18} />
                      </span>
                      Block group
                    </button>
                  </>
                ) : (
                  <button
                    className="row danger"
                    onClick={() => (conv.blocked ? actions.setBlocked(conv, false) : setModal("block"))}
                  >
                    <span className="ico">
                      <Ban size={18} />
                    </span>
                    {conv.blocked ? "Unblock" : "Block"}
                  </button>
                )}
                <button
                  className="row danger"
                  onClick={() => actions.toast("Thanks — this demo doesn’t send spam reports.")}
                >
                  <span className="ico">
                    <CircleAlert size={18} />
                  </span>
                  Report spam
                </button>
              </div>
            )}
            {isGroup && isAdmin && !conv.ended && (
              <div className="card">
                <button className="row danger" onClick={() => setModal("end")}>
                  <span className="ico">
                    <CircleX size={18} />
                  </span>
                  End group
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {modal === "nickname" && <NicknameModal conv={conv} onClose={() => setModal(null)} />}
      {modal === "safety" && <SafetyNumberModal conv={conv} onClose={() => setModal(null)} />}
      {modal === "add" && <AddMembersModal conv={conv} onClose={() => setModal(null)} />}
      {modal === "edit" && <EditGroupModal conv={conv} onClose={() => setModal(null)} />}
      {modal === "timer" && <CustomTimerModal conv={conv} onClose={() => setModal(null)} />}
      {modal === "addToGroup" && <AddToGroupModal conv={conv} onClose={() => setModal(null)} />}
      {modal === "leave" && <LeaveGroupDialog conv={conv} onClose={() => setModal(null)} />}
      {modal === "block" && (
        <Dialog
          title={`Block ${conv.name}?`}
          text="Blocked people won’t be able to call you or send you messages."
          onClose={() => setModal(null)}
          buttons={[{ label: "Block", kind: "danger", onClick: () => actions.setBlocked(conv, true) }]}
        />
      )}
      {modal === "end" && (
        <Dialog
          title="End group?"
          text="Members will no longer be able to send messages. The chat history stays."
          onClose={() => setModal(null)}
          buttons={[
            {
              label: "End group",
              kind: "danger",
              onClick: () =>
                api
                  .endGroup(conv.id)
                  .then(() => actions.reloadConversation(conv.id))
                  .catch((e) => actions.toast(e.message)),
            },
          ]}
        />
      )}
      {member && <MemberModal conv={conv} member={member} onClose={() => setMember(null)} />}
    </div>
  );
}
