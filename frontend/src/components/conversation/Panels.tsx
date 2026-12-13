"use client";
// Panels that slide over the conversation (Message details, All media, Permissions,
// Requests & Invites) and the Forward dialog.
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, Copy, Download, QrCode, RotateCcw, Search, Share, X } from "@/components/iconset";
import QRCode from "qrcode";
import { api, fileUrl } from "@/lib/api";
import { fileSize, fullDate } from "@/lib/format";
import type { Conversation, MediaItem, Message, MessageInfo, Permission } from "@/lib/types";
import { useApp } from "@/store/AppStore";
import Avatar from "../Avatar";
import { StatusIcon } from "../Icons";
import { avatarKind } from "../left/ConversationListItem";
import { Dialog, Modal, SelectPill, Switch } from "../ui";

function PanelTop({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="page-top">
      <button className="icon-btn" onClick={onBack} aria-label="Go back">
        <ChevronLeft size={22} />
      </button>
      <h2>{title}</h2>
    </div>
  );
}

export function MessageInfoPanel({ conv, messageId }: { conv: Conversation; messageId: number }) {
  const { state, actions } = useApp();
  const [info, setInfo] = useState<MessageInfo | null>(null);
  useEffect(() => {
    api
      .info(messageId)
      .then(setInfo)
      .catch((e) => actions.toast(e.message));
  }, [messageId, actions]);
  const m = info?.message;
  const mine = m?.sender?.id === state.me?.id;
  const groups = info
    ? (["read", "delivered", "sent"] as const)
        .map((status) => ({ status, people: info.recipients.filter((r) => r.status === status) }))
        .filter((g) => g.people.length)
    : [];
  const heading = { read: "Read by", delivered: "Delivered to", sent: "Sent to" };
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      <PanelTop title="Message details" onBack={() => actions.set({ panel: null })} />
      <div className="page">
        <div className="page-inner">
          {!m ? (
            <div className="spinner" style={{ margin: "40px auto" }} />
          ) : (
            <>
              <div className={`msg-row ${mine ? "out" : "in"} first`} style={{ marginBottom: 20 }}>
                <div className="msg-col" style={{ maxWidth: "100%" }}>
                  <div className="bubble">
                    <span className="text">
                      {m.body || (m.attachments[0] ? `📎 ${m.attachments[0].file_name}` : "")}
                    </span>
                  </div>
                </div>
              </div>
              <div className="card">
                <div className="row">
                  <span className="grow label">Sent</span>
                  <span className="value">{fullDate(m.created_at)}</span>
                </div>
                {!mine && m.sender && (
                  <div className="row">
                    <span className="grow label">From</span>
                    <span className="value">{m.sender.display_name}</span>
                  </div>
                )}
                {m.edited_at && (
                  <div className="row">
                    <span className="grow label">Edited</span>
                    <span className="value">{fullDate(m.edited_at)}</span>
                  </div>
                )}
                {m.expires_at && (
                  <div className="row">
                    <span className="grow label">Disappears</span>
                    <span className="value">{fullDate(m.expires_at)}</span>
                  </div>
                )}
                {m.attachments.map((a) => (
                  <div key={a.id} className="row">
                    <span className="grow label">{a.file_name}</span>
                    <span className="value">{fileSize(a.size)}</span>
                  </div>
                ))}
              </div>
              {mine &&
                groups.map((g) => (
                  <div key={g.status}>
                    <div className="card-title">{heading[g.status]}</div>
                    <div className="card">
                      {g.people.map((r) => (
                        <div key={r.user.id} className="row">
                          <Avatar
                            name={r.user.display_name}
                            color={r.user.avatar_color}
                            url={r.user.avatar_url}
                            size={32}
                          />
                          <span className="grow">{r.user.display_name}</span>
                          <span className="value">
                            {r.read_at ? fullDate(r.read_at) : r.delivered_at ? fullDate(r.delivered_at) : ""}
                            <StatusIcon status={r.status} size={13} />
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              {mine && conv.type === "note" && (
                <div className="card-note">Notes to yourself aren’t delivered to anyone else.</div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function MediaPanel({
  conv,
  onOpenImage,
  image,
  closeImage,
}: {
  conv: Conversation;
  onOpenImage: (url: string, name: string) => void;
  image: { url: string; name: string } | null;
  closeImage: () => void;
}) {
  const { actions } = useApp();
  const [items, setItems] = useState<MediaItem[] | null>(null);
  const [tab, setTab] = useState<"media" | "files">("media");
  useEffect(() => {
    api
      .media(conv.id)
      .then(setItems)
      .catch((e) => actions.toast(e.message));
  }, [conv.id, actions]);
  const media = (items ?? []).filter((a) => a.mime_type.startsWith("image/") || a.mime_type.startsWith("video/"));
  const files = (items ?? []).filter((a) => !media.includes(a));
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      <PanelTop title="All media" onBack={() => actions.set({ panel: null })} />
      <div className="page">
        <div className="page-inner">
          <div className="emoji-tabs" style={{ gridTemplateColumns: "1fr 1fr", maxWidth: 280, margin: "0 auto 16px" }}>
            <button className={tab === "media" ? "on" : ""} onClick={() => setTab("media")}>
              Media
            </button>
            <button className={tab === "files" ? "on" : ""} onClick={() => setTab("files")}>
              Files
            </button>
          </div>
          {!items && <div className="spinner" style={{ margin: "40px auto" }} />}
          {items &&
            tab === "media" &&
            (media.length ? (
              <div className="media-gallery">
                {media.map((a) =>
                  a.mime_type.startsWith("image/") ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={a.id}
                      src={fileUrl(a.url)}
                      alt={a.file_name}
                      onClick={() => onOpenImage(fileUrl(a.url), a.file_name)}
                    />
                  ) : (
                    <video
                      key={a.id}
                      src={fileUrl(a.url)}
                      style={{ width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: 6 }}
                    />
                  ),
                )}
              </div>
            ) : (
              <div className="empty-note">No media</div>
            ))}
          {items &&
            tab === "files" &&
            (files.length ? (
              <div className="card">
                {files.map((a) => (
                  <a
                    key={a.id}
                    className="row"
                    href={fileUrl(a.url)}
                    download={a.file_name}
                    style={{ color: "inherit" }}
                  >
                    <span className="grow">
                      <div className="label">{a.file_name}</div>
                      <div className="desc">
                        {fileSize(a.size)} · {fullDate(a.created_at)}
                      </div>
                    </span>
                    <Download size={18} />
                  </a>
                ))}
              </div>
            ) : (
              <div className="empty-note">No files</div>
            ))}
        </div>
      </div>
      {image && (
        <div className="lightbox" role="dialog" aria-label={image.name}>
          <div className="lightbox-top">
            <button className="icon-btn" autoFocus onClick={closeImage} aria-label="Close">
              <X size={22} />
            </button>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image.url} alt={image.name} onClick={closeImage} />
        </div>
      )}
    </div>
  );
}

export function PermissionsPanel({ conv }: { conv: Conversation }) {
  const { actions } = useApp();
  const options = [
    { value: "all" as Permission, label: "All members" },
    { value: "admins" as Permission, label: "Only admins" },
  ];
  const set = (key: string, v: Permission) =>
    actions.updateConversation(conv.id, { [key]: v }).catch((e) => actions.toast(e.message));
  const rows: { key: string; title: string; desc: string; value: Permission }[] = [
    {
      key: "perm_add_members",
      title: "Who can add members",
      desc: "Choose who can add members to this group.",
      value: conv.permissions.add_members,
    },
    {
      key: "perm_edit_info",
      title: "Who can edit group info",
      desc: "Choose who can edit group name, photo, description, disappearing messages timer and pinned messages.",
      value: conv.permissions.edit_info,
    },
    {
      key: "perm_send_messages",
      title: "Who can send messages",
      desc: "Choose who can send messages to the group.",
      value: conv.permissions.send_messages,
    },
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      <PanelTop title="Permissions" onBack={() => actions.set({ panel: { kind: "settings" } })} />
      <div className="page">
        <div className="page-inner">
          <div className="card">
            {rows.map((r) => (
              <div key={r.key} className="row">
                <span className="grow">
                  <div className="label">{r.title}</div>
                  <div className="desc">{r.desc}</div>
                </span>
                <SelectPill label={r.title} value={r.value} options={options} onChange={(v) => set(r.key, v)} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function RequestsPanel({ conv }: { conv: Conversation }) {
  const { actions } = useApp();
  const requests = conv.group_link?.requests ?? [];
  async function decide(userId: number, decision: "approve" | "deny") {
    try {
      actions.upsertConversation(await api.decideRequest(conv.id, userId, decision));
      actions.toast(decision === "approve" ? "Request approved" : "Request denied");
    } catch (e) {
      actions.toast((e as Error).message);
    }
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      <PanelTop title="Requests & Invites" onBack={() => actions.set({ panel: { kind: "settings" } })} />
      <div className="page">
        <div className="page-inner">
          <div className="card-title">Requests</div>
          <div className="card">
            {requests.length === 0 && <div className="row muted">No pending requests.</div>}
            {requests.map((u) => (
              <div key={u.id} className="row">
                <Avatar name={u.display_name} color={u.avatar_color} url={u.avatar_url} size={36} />
                <span className="grow" style={{ marginLeft: 10 }}>
                  {u.display_name}
                </span>
                <button className="btn small" onClick={() => decide(u.id, "deny")}>
                  Deny
                </button>
                <button className="btn small primary" style={{ marginLeft: 6 }} onClick={() => decide(u.id, "approve")}>
                  Approve
                </button>
              </div>
            ))}
          </div>
          <div className="card-note">
            People who use the group link when “Require admin approval” is on appear here. Only admins can see and
            approve requests.
          </div>
        </div>
      </div>
    </div>
  );
}

/** Group settings > Group link: on/off, share, copy, QR code, reset, admin approval. */
export function GroupLinkPanel({ conv }: { conv: Conversation }) {
  const { actions } = useApp();
  const link = conv.group_link;
  const [qr, setQr] = useState("");
  const [showQr, setShowQr] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const url = link?.token ? `${window.location.origin}/join/${link.token}` : "";
  useEffect(() => {
    if (!showQr || !url) return;
    QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" }).then(setQr);
  }, [showQr, url]);
  async function update(data: { enabled?: boolean; requires_approval?: boolean }) {
    try {
      actions.upsertConversation(await api.setGroupLink(conv.id, data));
    } catch (e) {
      actions.toast((e as Error).message);
    }
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      <PanelTop title="Group link" onBack={() => actions.set({ panel: { kind: "settings" } })} />
      <div className="page">
        <div className="page-inner cards">
          <div className="card">
            <div className="row">
              <span className="grow">
                <div className="label">Group link</div>
                <div className="desc">Anyone with the link can view the group’s name and photo and join.</div>
              </span>
              <Switch label="Group link" checked={!!link?.enabled} onChange={(v) => update({ enabled: v })} />
            </div>
            {link?.enabled && <div className="row link-url">{url}</div>}
          </div>
          {link?.enabled && (
            <>
              <div className="card">
                <button
                  className="row"
                  onClick={async () => {
                    if (navigator.share) await navigator.share({ title: conv.name, url }).catch(() => {});
                    else {
                      await navigator.clipboard?.writeText(url);
                      actions.toast("Link copied");
                    }
                  }}
                >
                  <span className="ico">
                    <Share size={18} />
                  </span>
                  <span className="grow">Share</span>
                </button>
                <button
                  className="row"
                  onClick={() => navigator.clipboard?.writeText(url).then(() => actions.toast("Link copied"))}
                >
                  <span className="ico">
                    <Copy size={18} />
                  </span>
                  <span className="grow">Copy link</span>
                </button>
                <button className="row" onClick={() => setShowQr(true)}>
                  <span className="ico">
                    <QrCode size={18} />
                  </span>
                  <span className="grow">QR code</span>
                </button>
                <button className="row" onClick={() => setConfirmReset(true)}>
                  <span className="ico">
                    <RotateCcw size={18} />
                  </span>
                  <span className="grow">Reset link</span>
                </button>
              </div>
              <div className="card">
                <div className="row">
                  <span className="grow">
                    <div className="label">Require admin approval</div>
                    <div className="desc">Require an admin to approve new members joining via the group link.</div>
                  </span>
                  <Switch
                    label="Require admin approval"
                    checked={link.requires_approval}
                    onChange={(v) => update({ requires_approval: v })}
                  />
                </div>
              </div>
            </>
          )}
        </div>
      </div>
      {showQr && (
        <Modal title="Group QR code" onClose={() => setShowQr(false)} width={340}>
          <div className="group-qr">
            <div className="qr-inner" dangerouslySetInnerHTML={{ __html: qr }} />
            <div className="muted small" style={{ textAlign: "center" }}>
              Scan to join {conv.name}
            </div>
          </div>
        </Modal>
      )}
      {confirmReset && (
        <Dialog
          title="Reset link?"
          text="Your existing group link will no longer work. A new one will be created."
          onClose={() => setConfirmReset(false)}
          buttons={[
            {
              label: "Reset",
              kind: "danger",
              onClick: async () => {
                actions.upsertConversation(await api.resetGroupLink(conv.id));
                setConfirmReset(false);
                actions.toast("Group link reset");
              },
            },
          ]}
        />
      )}
    </div>
  );
}

/** "Forward" dialog: pick up to 5 chats, optional note, send. */
export function ForwardModal({ messages, onClose }: { messages: Message[]; onClose: () => void }) {
  const { state, actions } = useApp();
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<number[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const chats = useMemo(
    () =>
      Object.values(state.conversations)
        .filter((c) => !c.ended && c.my_role !== null && c.name.toLowerCase().includes(q.toLowerCase()))
        .sort((a, b) => b.last_activity_at.localeCompare(a.last_activity_at)),
    [state.conversations, q],
  );
  const send = async () => {
    setBusy(true);
    try {
      for (const [i, m] of messages.entries()) await api.forward(m.id, picked, i === messages.length - 1 ? note : "");
      actions.toast(`Message${messages.length > 1 ? "s" : ""} forwarded`);
      onClose();
    } catch (e) {
      actions.toast((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Forward message"
      onClose={onClose}
      width={420}
      footer={
        <>
          <input
            className="field"
            placeholder="Add a message"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            style={{ flex: 1 }}
          />
          <button className="btn primary" disabled={!picked.length || busy} onClick={send}>
            Send
          </button>
        </>
      }
    >
      <div className="search" style={{ marginBottom: 8 }}>
        <Search size={16} className="lead" />
        <input autoFocus placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} style={{ height: 32 }} />
      </div>
      <div style={{ maxHeight: 340, overflowY: "auto" }}>
        {chats.map((c) => {
          const on = picked.includes(c.id);
          return (
            <button
              key={c.id}
              className="list-row"
              onClick={() => setPicked((p) => (on ? p.filter((x) => x !== c.id) : p.length < 5 ? [...p, c.id] : p))}
            >
              <Avatar name={c.name} color={c.avatar_color} url={c.avatar_url} size={36} kind={avatarKind(c)} />
              <span className="grow">{c.name}</span>
              <span className={`check-circle ${on ? "on" : ""}`}>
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
