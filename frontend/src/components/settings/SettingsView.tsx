"use client";
// Settings, laid out like Signal Desktop: a profile card and section list on the left,
// a centred page of grouped cards on the right. Working settings: profile (name, about,
// username, photo), theme, zoom, read receipts, typing indicators, default timer, notifications,
// blocked users, export chat history, delete application data and log out.
import { useState, type ReactNode } from "react";
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  CircleUserRound,
  Clock3,
  Contrast,
  Database,
  ExternalLink,
  Globe,
  Heart,
  Laptop,
  Lock,
  LogOut,
  MessageCircle,
  Palette,
  Phone,
  Settings as Gear,
  Trash2,
  ZoomIn,
  MonitorSmartphone,
} from "@/components/iconset";
import { CHAT_COLORS, TIMER_OPTIONS } from "@/lib/format";
import { useApp, type Settings } from "@/store/AppStore";
import Avatar from "../Avatar";
import { ShowTabsButton } from "../left/ChatListPane";
import { Dialog, SelectPill, Switch } from "../ui";
import { askDevice, ExtraSelect, ExtraSwitch, KeepMutedArchived, Row, Top, type Page } from "./shared";
import { DeleteAccountPage, LinkedDevicesPage } from "./AccountPages";
import { ChatColorPage } from "./AppearancePages";
import { BlockedPage, PhonePrivacyPage } from "./PrivacyPages";
import { exportChatHistory } from "@/lib/exportChats";
import { AboutPage, NamePage, ProfilePage, UsernamePage } from "./ProfilePages";

const NAV: { id: Page; label: string; icon: ReactNode; sepBefore?: boolean; phoneOnly?: boolean }[] = [
  { id: "account", label: "Account", icon: <CircleUserRound size={20} /> },
  // The iPhone app lists this in Settings; the desktop app keeps it under Account.
  { id: "linked", label: "Linked devices", icon: <MonitorSmartphone size={20} />, phoneOnly: true },
  { id: "donate", label: "Donate to Signal", icon: <Heart size={20} /> },
  { id: "general", label: "General", icon: <Gear size={20} />, sepBefore: true },
  { id: "appearance", label: "Appearance", icon: <Contrast size={20} /> },
  { id: "chats", label: "Chats", icon: <MessageCircle size={20} /> },
  { id: "calls", label: "Calls", icon: <Phone size={20} /> },
  { id: "notifications", label: "Notifications", icon: <Bell size={20} /> },
  { id: "privacy", label: "Privacy", icon: <Lock size={20} /> },
  { id: "data", label: "Data usage", icon: <Database size={20} /> },
  { id: "backups", label: "Backups", icon: <Clock3 size={20} /> },
];

export default function SettingsView() {
  const { state, actions } = useApp();
  const me = state.me!;
  const s = state.settings;
  const [page, setPage] = useState<Page | null>(() => {
    try {
      const p = sessionStorage.getItem("open-settings") as Page | null;
      sessionStorage.removeItem("open-settings");
      return p;
    } catch {
      return null;
    }
  });
  const [dialog, setDialog] = useState<null | "logout" | "delete" | "resetNotif">(null);
  const current = page ?? "profile";
  const set = (patch: Partial<Settings>) => actions.updateSettings(patch);

  async function toggleNotifications(v: boolean) {
    if (v && "Notification" in window && Notification.permission === "default") await Notification.requestPermission();
    set({ notifications: v });
  }

  const content = (): ReactNode => {
    switch (current) {
      case "profile":
        return <ProfilePage go={setPage} />;
      case "name":
        return <NamePage go={setPage} />;
      case "about":
        return <AboutPage go={setPage} />;
      case "username":
        return <UsernamePage go={setPage} />;
      case "blocked":
        return <BlockedPage go={setPage} />;
      case "phone":
        return <PhonePrivacyPage go={setPage} />;
      case "deleteAccount":
        return <DeleteAccountPage go={setPage} />;
      case "chatColor":
        return <ChatColorPage go={setPage} />;
      case "linked":
        return <LinkedDevicesPage />;
      case "account":
        return (
          <>
            <Top title="Account" />
            <div className="page">
              <div className="page-inner cards">
                <div className="card">
                  <Row label="Phone number" icon={<Phone size={18} />}>
                    <span className="value">{me.phone}</span>
                  </Row>
                </div>
                <div className="card desktop-only">
                  <button className="row" onClick={() => setPage("linked")}>
                    <span className="ico">
                      <MonitorSmartphone size={18} />
                    </span>
                    <span className="grow">Linked devices</span>
                    <ChevronRight size={16} className="muted" />
                  </button>
                </div>
                <div className="card">
                  <button className="row" onClick={() => setDialog("logout")}>
                    <span className="ico">
                      <LogOut size={18} />
                    </span>
                    <span className="grow">Log out</span>
                  </button>
                  <button className="row danger" onClick={() => setPage("deleteAccount")}>
                    <span className="ico">
                      <Trash2 size={18} />
                    </span>
                    <span className="grow">Delete account</span>
                    <ChevronRight size={16} className="muted" />
                  </button>
                </div>
                <div className="card-note">
                  Logging out ends this session; sign in again with your number and code 123456. Deleting your account
                  can’t be undone.
                </div>
              </div>
            </div>
          </>
        );
      case "donate":
        return (
          <>
            <Top title="Donate to Signal" />
            <div className="page">
              <div className="page-inner">
                <div className="profile-hero">
                  <Avatar name={me.display_name} color={me.avatar_color} url={me.avatar_url} size={64} />
                  <div className="name" style={{ fontSize: 18 }}>
                    Proudly nonprofit
                  </div>
                  <div className="sub" style={{ maxWidth: 360 }}>
                    Signal is funded by donations. This demo links to the real donation page.
                  </div>
                  <a
                    className="btn primary"
                    href="https://signal.org/donate/"
                    target="_blank"
                    rel="noreferrer"
                    style={{ marginTop: 12 }}
                  >
                    Donate
                  </a>
                </div>
                <div className="card">
                  <a
                    className="row"
                    href="https://support.signal.org/hc/en-us/sections/360008185231"
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: "inherit" }}
                  >
                    <span className="grow">Donor FAQs</span>
                    <ExternalLink size={18} />
                  </a>
                </div>
              </div>
            </div>
          </>
        );
      case "general":
        return (
          <>
            <Top title="General" />
            <div className="page">
              <div className="page-inner cards">
                <div className="card">
                  <Row label="Phone Number">
                    <span className="value">{me.phone}</span>
                  </Row>
                  <Row label="Device Name">
                    <span className="value">Web browser</span>
                  </Row>
                </div>
                <div>
                  <div className="card-title">System</div>
                  <div className="card">
                    <ExtraSwitch
                      id="openAtLogin"
                      label="Open at computer login"
                      desc="Only available in the desktop app; a browser can’t start itself."
                    />
                  </div>
                </div>
                <div>
                  <div className="card-title">Permissions</div>
                  <div className="card">
                    <ExtraSwitch
                      id="mic"
                      label="Allow access to the microphone"
                      desc="Needed to record voice messages."
                      initial
                      onToggle={(v) => askDevice(v, { audio: true })}
                    />
                    <ExtraSwitch
                      id="camera"
                      label="Allow access to the camera"
                      desc="Needed to take photos from the chat."
                      onToggle={(v) => askDevice(v, { video: true })}
                    />
                  </div>
                </div>
                <div>
                  <div className="card-title">Updates</div>
                  <div className="card">
                    <ExtraSwitch
                      id="autoUpdate"
                      label="Automatically download updates"
                      desc="The web version always loads the latest release."
                      initial
                    />
                  </div>
                </div>
                <div className="card">
                  <Row
                    label="Delete application data"
                    desc="This will delete all data in this browser, removing your session and saved settings."
                  >
                    <button className="btn destructive small" onClick={() => setDialog("delete")}>
                      Delete data
                    </button>
                  </Row>
                </div>
              </div>
            </div>
          </>
        );
      case "appearance":
        return (
          <>
            <Top title="Appearance" />
            <div className="page">
              <div className="page-inner">
                <div className="card">
                  <button className="row" onClick={() => actions.toast("More languages are coming soon")}>
                    <span className="ico">
                      <Globe size={18} />
                    </span>
                    <span className="grow">Language</span>
                    <span className="value">
                      System Language <ChevronRight size={16} />
                    </span>
                  </button>
                  <Row label="Theme" icon={<Contrast size={18} />}>
                    <SelectPill
                      label="Theme"
                      value={s.theme}
                      onChange={(v) => set({ theme: v })}
                      options={[
                        { value: "system", label: "System" },
                        { value: "light", label: "Light" },
                        { value: "dark", label: "Dark" },
                      ]}
                    />
                  </Row>
                  <button className="row" onClick={() => setPage("chatColor")}>
                    <span className="ico">
                      <Palette size={18} />
                    </span>
                    <span className="grow">Chat color</span>
                    <span
                      className="color-dot"
                      style={{
                        background: CHAT_COLORS.find((c) => c.name === (s.extra.chatColor ?? "Ultramarine"))?.value,
                      }}
                    />
                    <ChevronRight size={16} className="muted" />
                  </button>
                  <Row label="Zoom level" icon={<ZoomIn size={18} />}>
                    <SelectPill
                      label="Zoom level"
                      value={s.zoom}
                      onChange={(v) => set({ zoom: v })}
                      options={[0.75, 0.9, 1, 1.1, 1.25, 1.5].map((z) => ({
                        value: z,
                        label: `${Math.round(z * 100)}%`,
                      }))}
                    />
                  </Row>
                </div>
              </div>
            </div>
          </>
        );
      case "chats":
        return (
          <>
            <Top title="Chats" />
            <div className="page">
              <div className="page-inner cards">
                <div className="card">
                  <ExtraSwitch
                    id="addressPhotos"
                    label="Use address book photos"
                    desc="Display contact photos from your address book if available."
                  />
                  <KeepMutedArchived />
                </div>
                <div>
                  <div className="card-title">Text input</div>
                  <div className="card">
                    <ExtraSwitch id="spellcheck" label="Spell check text entered in message composition box" initial />
                    <ExtraSwitch id="formatting" label="Show text formatting popover when text is selected" initial />
                    <ExtraSwitch
                      id="linkPreviews"
                      label="Generate link previews"
                      desc="Retrieve link previews directly from websites for messages you send."
                      initial
                    />
                    <ExtraSwitch
                      id="emoticons"
                      label="Convert typed emoticons to emoji"
                      desc="For example, :-) will be converted to 🙂"
                      initial
                    />
                    <Row label="Send with Enter" desc="When off, use Ctrl/⌘ + Enter to send.">
                      <Switch
                        label="Send with Enter"
                        checked={s.enterToSend}
                        onChange={(v) => set({ enterToSend: v })}
                      />
                    </Row>
                    <Row label="Emoji skin tone">
                      <span className="skin-tones">
                        {["✋", "✋🏻", "✋🏼", "✋🏽", "✋🏾", "✋🏿"].map((e, i) => (
                          <button
                            key={e}
                            className={s.skinTone === i ? "on" : ""}
                            onClick={() => set({ skinTone: i })}
                            aria-label={`Skin tone ${i}`}
                          >
                            {e}
                          </button>
                        ))}
                      </span>
                    </Row>
                  </div>
                </div>
                <div>
                  <div className="card-title">Chat folders</div>
                  <div className="card">
                    <button className="row" onClick={() => actions.toast("Chat folders are coming soon")}>
                      <span className="grow">
                        <div className="label">Add a chat folder</div>
                        <div className="desc">
                          Organize your chats into folders and quickly switch between them on your chat list.
                        </div>
                      </span>
                      <ChevronRight size={16} className="muted" />
                    </button>
                  </div>
                </div>
                <div className="card">
                  <Row
                    label="Export chat history"
                    desc="Export a machine-readable JSON copy of all your chats. Disappearing messages will not be exported."
                  >
                    <button
                      className="btn small"
                      onClick={() =>
                        exportChatHistory()
                          .then(() => actions.toast("Chat history exported"))
                          .catch((e) => actions.toast(e.message))
                      }
                    >
                      Export
                    </button>
                  </Row>
                </div>
                <div className="card">
                  <Row label="Import contacts" desc="Import all Signal groups and contacts from your mobile device.">
                    <button className="btn small" onClick={() => actions.toast("Contacts are already up to date")}>
                      Import now
                    </button>
                  </Row>
                </div>
              </div>
            </div>
          </>
        );
      case "calls":
        return (
          <>
            <Top title="Calls" />
            <div className="page">
              <div className="page-inner cards">
                <div className="card">
                  <ExtraSwitch id="incomingCalls" label="Enable incoming calls" initial />
                  <ExtraSwitch id="callSounds" label="Play calling sounds" initial />
                </div>
                <div>
                  <div className="card-title">Devices</div>
                  <div className="card">
                    <ExtraSelect id="video" label="Video" options={["Default camera"]} initial="Default camera" />
                    <ExtraSelect
                      id="microphone"
                      label="Microphone"
                      options={["Default microphone"]}
                      initial="Default microphone"
                    />
                    <ExtraSelect
                      id="speakers"
                      label="Speakers"
                      options={["Default speakers"]}
                      initial="Default speakers"
                    />
                  </div>
                </div>
                <div>
                  <div className="card-title">Advanced</div>
                  <div className="card">
                    <ExtraSwitch
                      id="relayCalls"
                      label="Always relay calls"
                      desc="Relay all calls through the Signal server to avoid revealing your IP address to your contact. Enabling will reduce call quality."
                    />
                  </div>
                </div>
                <div className="card-note">Voice and video calls are coming soon in this clone.</div>
              </div>
            </div>
          </>
        );
      case "notifications":
        return (
          <>
            <Top title="Notifications" />
            <div className="page">
              <div className="page-inner cards">
                <div className="card">
                  <Row label="Enable notifications">
                    <Switch label="Enable notifications" checked={s.notifications} onChange={toggleNotifications} />
                  </Row>
                  <Row label="Show">
                    <SelectPill
                      label="Show"
                      value={s.notificationContent}
                      onChange={(v) => set({ notificationContent: v })}
                      options={[
                        { value: "name-content", label: "Name, content, and actions" },
                        { value: "name", label: "Name only" },
                        { value: "none", label: "No name or content" },
                      ]}
                    />
                  </Row>
                  <ExtraSelect
                    id="whileMuted"
                    label="While muted"
                    desc="Choose notifications to show for muted chats."
                    options={["Mentions, replies", "None"]}
                    initial="Mentions, replies"
                  />
                </div>
                <div className="card">
                  <ExtraSwitch
                    id="reactionNotif"
                    label="Reaction notifications"
                    desc="Notify when someone reacts to your message"
                    initial
                  />
                  <ExtraSwitch
                    id="unreadReminders"
                    label="Unread reminders"
                    desc="Occasionally notify when there are unread messages in muted chats."
                  />
                </div>
                <div>
                  <div className="card-title">Sounds</div>
                  <div className="card">
                    <Row label="Push notification sounds">
                      <Switch
                        label="Push notification sounds"
                        checked={s.notificationSound}
                        onChange={(v) => set({ notificationSound: v })}
                      />
                    </Row>
                    <ExtraSwitch
                      id="inChatSounds"
                      label="In-chat message sounds"
                      desc="Hear a notification sound for sent and received messages while in the chat."
                    />
                  </div>
                </div>
                <div>
                  <div className="card-title">Unread badges</div>
                  <div className="card">
                    <ExtraSelect
                      id="badgeCount"
                      label="Badge count"
                      desc="Select if the badge count displays the number of unread messages or the number of unread chats"
                      options={["Unread messages", "Unread chats"]}
                      initial="Unread messages"
                    />
                    <ExtraSwitch
                      id="includeMuted"
                      label="Include muted chats in app badge"
                      desc="Chat folder badges will always include muted chats"
                    />
                  </div>
                </div>
                <div className="card">
                  <button className="row" onClick={() => actions.toast("Notification profiles are coming soon")}>
                    <span className="grow">
                      <div className="label">Notification profiles</div>
                      <div className="desc">Add or edit notification profiles</div>
                    </span>
                    <ChevronRight size={16} className="muted" />
                  </button>
                </div>
                <div className="card">
                  <Row label="Reset notification settings to default, including custom settings for your chats.">
                    <button className="btn destructive small" onClick={() => setDialog("resetNotif")}>
                      Reset
                    </button>
                  </Row>
                </div>
                {typeof Notification !== "undefined" && (
                  <div className="card-note">Browser notification permission: {Notification.permission}</div>
                )}
              </div>
            </div>
          </>
        );
      case "privacy":
        return (
          <>
            <Top title="Privacy" />
            <div className="page">
              <div className="page-inner cards">
                <div className="card">
                  <button className="row" onClick={() => setPage("phone")}>
                    <span className="grow">
                      <div className="label">Phone Number</div>
                      <div className="desc">
                        Choose who can see your phone number and who can contact you on Signal with it.
                      </div>
                    </span>
                    <ChevronRight size={16} className="muted" />
                  </button>
                </div>
                <div className="card">
                  <button className="row" onClick={() => setPage("blocked")}>
                    <span className="grow">
                      <div className="label">Blocked</div>
                      <div className="desc">Manage blocked users</div>
                    </span>
                    <ChevronRight size={16} className="muted" />
                  </button>
                </div>
                <div>
                  <div className="card-title">Messaging</div>
                  <div className="card">
                    <Row label="Read receipts">
                      <Switch
                        label="Read receipts"
                        checked={s.readReceipts}
                        onChange={(v) => set({ readReceipts: v })}
                      />
                    </Row>
                    <Row label="Typing indicators">
                      <Switch
                        label="Typing indicators"
                        checked={s.typingIndicators}
                        onChange={(v) => set({ typingIndicators: v })}
                      />
                    </Row>
                  </div>
                  <div className="card-note">
                    See and share when messages have been read and typed. If disabled, you won’t see read receipts or
                    typing indicators from others.
                  </div>
                </div>
                <div>
                  <div className="card-title">Disappearing messages</div>
                  <div className="card">
                    <Row
                      label="Default timer for new chats"
                      desc="Set a default disappearing message timer for all new chats started by you."
                    >
                      <SelectPill
                        label="Default timer for new chats"
                        value={me.default_disappearing_seconds}
                        onChange={(v) =>
                          actions
                            .updateProfile({ default_disappearing_seconds: v })
                            .catch((e) => actions.toast(e.message))
                        }
                        options={TIMER_OPTIONS.map((o) => ({ value: o.seconds, label: o.label }))}
                      />
                    </Row>
                  </div>
                </div>
                <div>
                  <div className="card-title">Stories</div>
                  <div className="card">
                    <Row
                      label="Share & View Stories"
                      desc="If you opt out of stories you will no longer be able to share or view stories."
                    >
                      <button
                        className="btn destructive small"
                        onClick={() => actions.toast("Stories are coming soon")}
                      >
                        Turn off stories
                      </button>
                    </Row>
                  </div>
                </div>
                <div>
                  <div className="card-title">Sealed Sender</div>
                  <div className="card">
                    <ExtraSwitch
                      id="sealedIcon"
                      label="Show status icon"
                      desc="Show an icon in message details when they were delivered using sealed sender."
                    />
                  </div>
                </div>
                <div>
                  <div className="card-title">Advanced</div>
                  <div className="card">
                    <ExtraSwitch
                      id="keyVerification"
                      label="Automatic key verification"
                      desc="When enabled, Signal will attempt to automatically verify the encryption of 1:1 chats."
                      initial
                    />
                  </div>
                </div>
              </div>
            </div>
          </>
        );
      case "data":
        return (
          <>
            <Top title="Data usage" />
            <div className="page">
              <div className="page-inner cards">
                <div>
                  <div className="card-title">Media auto-download</div>
                  <div className="card">
                    <ExtraSwitch id="dlPhotos" label="Photos" initial />
                    <ExtraSwitch id="dlVideos" label="Videos" initial />
                    <ExtraSwitch id="dlAudio" label="Audio" initial />
                    <ExtraSwitch id="dlDocs" label="Documents" initial />
                  </div>
                  <div className="card-note">Voice messages and stickers are always auto-downloaded.</div>
                </div>
                <div className="card">
                  <ExtraSelect
                    id="mediaQuality"
                    label="Sent media quality"
                    desc="Sending high quality media will use more data."
                    options={["Standard", "High"]}
                    initial="Standard"
                  />
                </div>
              </div>
            </div>
          </>
        );
      case "backups":
        return (
          <>
            <Top title="Backups" />
            <div className="page">
              <div className="page-inner">
                <p className="muted" style={{ fontSize: 13 }}>
                  Back up your message history so you never lose data when you get a new phone or reinstall Signal.
                </p>
                <div className="row" style={{ padding: "8px 0" }}>
                  <span className="ico">
                    <Clock3 size={18} />
                  </span>
                  <span className="grow">
                    <div className="label">Signal Secure Backups</div>
                    <div className="desc">
                      Automatic backups with Signal’s secure, end-to-end encrypted storage service. Get started on your
                      phone.
                    </div>
                  </span>
                </div>
                <div style={{ height: 1, background: "var(--divider)", margin: "8px 0 4px" }} />
                <div className="card-title">Other ways to back up</div>
                <div className="row" style={{ padding: "8px 0" }}>
                  <span className="ico">
                    <Laptop size={18} />
                  </span>
                  <span className="grow">
                    <div className="label">Desktop backups</div>
                    <div className="desc">
                      Create an end-to-end encrypted backup that you can restore on your phone.
                    </div>
                  </span>
                  <button className="btn small" onClick={() => actions.toast("Backups are coming soon")}>
                    Set up
                  </button>
                </div>
              </div>
            </div>
          </>
        );
    }
  };

  const navActive = (id: Page) =>
    current === id ||
    (id === "privacy" && (current === "blocked" || current === "phone")) ||
    (id === "account" && current === "deleteAccount") ||
    (id === "account" && current === "linked") ||
    (id === "appearance" && current === "chatColor");

  return (
    <div className={`settings ${page ? "page-open" : ""}`}>
      <nav className="settings-nav" aria-label="Settings">
        <div className="pane-header settings-header" style={{ padding: "0 4px" }}>
          <button
            className="icon-btn mobile-only"
            onClick={() => actions.set({ view: "chats" })}
            aria-label="Back to chats"
          >
            <ChevronLeft size={24} />
          </button>
          <ShowTabsButton />
          <h1>Settings</h1>
        </div>
        <button
          className={`profile-card ${["profile", "name", "about", "username"].includes(current) ? "active" : ""}`}
          onClick={() => setPage("profile")}
        >
          <Avatar name={me.display_name} color={me.avatar_color} url={me.avatar_url} size={48} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {me.display_name}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-2)" }}>{me.phone}</div>
          </span>
        </button>
        {NAV.map((n) => (
          <div key={n.id}>
            {n.sepBefore && <div className="sep" />}
            <button
              className={`item ${navActive(n.id) ? "active" : ""} ${n.phoneOnly ? "mobile-only" : ""}`}
              onClick={() => setPage(n.id)}
            >
              {n.icon}
              <span style={{ flex: 1 }}>{n.label}</span>
              <ChevronRight size={16} className="muted mobile-only" />
            </button>
          </div>
        ))}
      </nav>
      <section className="settings-main main-pane">
        <button
          className="icon-btn mobile-only"
          onClick={() => setPage(null)}
          aria-label="Back to settings"
          style={{ position: "absolute", top: 12, left: 12, zIndex: 3 }}
        >
          <ChevronLeft size={22} />
        </button>
        {content()}
      </section>
      {dialog === "logout" && (
        <Dialog
          title="Log out?"
          text="You’ll need your phone number and verification code to sign in again."
          onClose={() => setDialog(null)}
          buttons={[{ label: "Log out", kind: "danger", onClick: () => actions.logout() }]}
        />
      )}
      {dialog === "delete" && (
        <Dialog
          title="Delete all data?"
          text="You are about to delete all of this app’s saved data in this browser, including settings, and log out. Your account and messages on the server are not deleted."
          onClose={() => setDialog(null)}
          buttons={[
            {
              label: "Delete all data",
              kind: "danger",
              onClick: async () => {
                localStorage.clear();
                await actions.logout();
              },
            },
          ]}
        />
      )}
      {dialog === "resetNotif" && (
        <Dialog
          title="Reset notification settings?"
          onClose={() => setDialog(null)}
          buttons={[
            {
              label: "Reset",
              onClick: () =>
                set({ notifications: true, notificationContent: "name-content", notificationSound: false }),
            },
          ]}
        />
      )}
    </div>
  );
}
