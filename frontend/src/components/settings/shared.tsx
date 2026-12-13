"use client";
// Shared building blocks for the settings pages: page header, rows, switches, selects and radio rows.
import { type ReactNode } from "react";
import { ChevronLeft } from "@/components/iconset";
import { useApp } from "@/store/AppStore";
import { SelectPill, Switch } from "../ui";

export type Page =
  | "profile"
  | "name"
  | "about"
  | "username"
  | "account"
  | "donate"
  | "general"
  | "appearance"
  | "chats"
  | "calls"
  | "notifications"
  | "privacy"
  | "blocked"
  | "phone"
  | "deleteAccount"
  | "linked"
  | "chatColor"
  | "data"
  | "backups";

export function Top({ title, onBack }: { title: string; onBack?: () => void }) {
  return (
    <div className="page-top">
      {onBack && (
        <button className="icon-btn" onClick={onBack} aria-label="Back">
          <ChevronLeft size={22} />
        </button>
      )}
      <h2>{title}</h2>
    </div>
  );
}

export function Row({
  label,
  desc,
  children,
  icon,
}: {
  label: string;
  desc?: string;
  children?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="row">
      {icon && <span className="ico">{icon}</span>}
      <span className="grow">
        <div className="label">{label}</div>
        {desc && <div className="desc">{desc}</div>}
      </span>
      {children}
    </div>
  );
}

/** A switch row whose value lives in Settings.extra (placeholder settings that only need to remember a value). */
export function ExtraSwitch({
  id,
  label,
  desc,
  initial = false,
  onToggle,
}: {
  id: string;
  label: string;
  desc?: string;
  initial?: boolean;
  /** Runs before the value is saved; return false to keep the switch off. */
  onToggle?: (v: boolean) => Promise<boolean> | boolean;
}) {
  const { state, actions } = useApp();
  const value = (state.settings.extra[id] as boolean | undefined) ?? initial;
  return (
    <Row label={label} desc={desc}>
      <Switch
        label={label}
        checked={value}
        onChange={async (v) => {
          if (onToggle && !(await onToggle(v))) return;
          actions.updateSettings({ extra: { ...state.settings.extra, [id]: v } });
        }}
      />
    </Row>
  );
}

export function ExtraSelect({
  id,
  label,
  desc,
  options,
  initial,
}: {
  id: string;
  label: string;
  desc?: string;
  options: string[];
  initial: string;
}) {
  const { state, actions } = useApp();
  const value = (state.settings.extra[id] as string | undefined) ?? initial;
  return (
    <Row label={label} desc={desc}>
      <SelectPill
        label={label}
        value={value}
        options={options.map((o) => ({ value: o, label: o }))}
        onChange={(v) => actions.updateSettings({ extra: { ...state.settings.extra, [id]: v } })}
      />
    </Row>
  );
}

/** Ask the browser for microphone/camera access when a permission switch is turned on. */
export async function askDevice(on: boolean, kind: MediaStreamConstraints): Promise<boolean> {
  if (!on) return true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia(kind);
    stream.getTracks().forEach((t) => t.stop());
    return true;
  } catch {
    alert("Your browser blocked access. Allow it in the browser’s site settings, then try again.");
    return false;
  }
}

/** Chats > "Keep muted chats archived" — stored on the server because the server decides when to unarchive. */
export function KeepMutedArchived() {
  const { state, actions } = useApp();
  return (
    <Row
      label="Keep muted chats archived"
      desc="Muted chats that are archived will remain archived when a new message arrives."
    >
      <Switch
        label="Keep muted chats archived"
        checked={!!state.me?.keep_muted_archived}
        onChange={(v) => actions.updateProfile({ keep_muted_archived: v }).catch((e) => actions.toast(e.message))}
      />
    </Row>
  );
}

export function Radio({
  checked,
  label,
  desc,
  onClick,
}: {
  checked: boolean;
  label: string;
  desc?: string;
  onClick: () => void;
}) {
  return (
    <button className="row radio-row" role="radio" aria-checked={checked} onClick={onClick}>
      <span className={`radio ${checked ? "on" : ""}`} />
      <span className="grow">
        <div className="label">{label}</div>
        {desc && <div className="desc">{desc}</div>}
      </span>
    </button>
  );
}

/** Privacy > Phone Number: who can see it, and who can find you with it. */
