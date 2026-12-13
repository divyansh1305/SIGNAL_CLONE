"use client";
// Privacy pages: Phone number (who can see / find it) and Blocked users.
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { User } from "@/lib/types";
import { useApp } from "@/store/AppStore";
import Avatar from "../Avatar";
import { Radio, Top, type Page } from "./shared";

export function PhonePrivacyPage({ go }: { go: (p: Page) => void }) {
  const { state, actions } = useApp();
  const me = state.me!;
  const save = (data: Parameters<typeof actions.updateProfile>[0]) =>
    actions.updateProfile(data).catch((e) => actions.toast(e.message));
  return (
    <>
      <Top title="Phone Number" onBack={() => go("privacy")} />
      <div className="page">
        <div className="page-inner cards">
          <div>
            <div className="card-title">Who can see my number</div>
            <div className="card" role="radiogroup" aria-label="Who can see my number">
              <Radio
                checked={me.phone_sharing === "everyone"}
                label="Everyone"
                onClick={() => save({ phone_sharing: "everyone" })}
              />
              <Radio
                checked={me.phone_sharing === "nobody"}
                label="Nobody"
                onClick={() => save({ phone_sharing: "nobody" })}
              />
            </div>
            <div className="card-note">
              {me.phone_sharing === "everyone"
                ? "Your phone number will be visible to people and groups you message."
                : "Nobody will see your phone number on Signal, even if you message them. People who already have it saved as a contact still see it."}
            </div>
          </div>
          <div>
            <div className="card-title">Who can find me by number</div>
            <div className="card" role="radiogroup" aria-label="Who can find me by number">
              <Radio
                checked={me.discoverable_by_phone}
                label="Everyone"
                onClick={() => save({ discoverable_by_phone: true })}
              />
              <Radio
                checked={!me.discoverable_by_phone}
                label="Nobody"
                onClick={() =>
                  me.phone_sharing === "everyone"
                    ? actions.toast("To change this, set “Who can see my number” to Nobody.")
                    : save({ discoverable_by_phone: false })
                }
              />
            </div>
            <div className="card-note">
              {me.discoverable_by_phone
                ? "Anyone who has your phone number will see you’re on Signal and can start chats with you."
                : "Nobody will be able to see that you’re on Signal unless you message them or have an existing chat with them."}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

/** Account > Delete account. Like Signal, you confirm by typing your phone number. */
export function BlockedPage({ go }: { go: (p: Page) => void }) {
  const { actions } = useApp();
  const [list, setList] = useState<User[] | null>(null);
  const load = () =>
    api
      .blocks()
      .then(setList)
      .catch(() => setList([]));
  useEffect(() => {
    load();
  }, []);
  return (
    <>
      <Top title="Blocked" onBack={() => go("privacy")} />
      <div className="page">
        <div className="page-inner">
          <div className="card">
            {list?.length === 0 && <div className="row muted">No users or groups</div>}
            {list?.map((u) => (
              <div key={u.id} className="row">
                <Avatar name={u.display_name} color={u.avatar_color} url={u.avatar_url} size={32} />
                <span className="grow">{u.display_name}</span>
                <button
                  className="btn small"
                  onClick={async () => {
                    await api.unblock(u.id);
                    load();
                    actions.refresh().catch(() => {});
                  }}
                >
                  Unblock
                </button>
              </div>
            ))}
          </div>
          <div className="card-note">Blocked people won’t be able to call you or send you messages.</div>
        </div>
      </div>
    </>
  );
}
