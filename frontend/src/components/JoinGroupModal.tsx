"use client";
/** "Join group?" sheet shown after opening a group link. */
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { JoinPreview } from "@/lib/types";
import { useApp } from "@/store/AppStore";
import Avatar from "./Avatar";
import { Modal } from "./ui";

export default function JoinGroupModal() {
  const { actions } = useApp();
  const [token, setToken] = useState<string | null>(null);
  const [info, setInfo] = useState<JoinPreview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // A scanned "link new device" QR code opens Settings > Linked devices.
  useEffect(() => {
    try {
      if (sessionStorage.getItem("open-settings")) actions.set({ view: "settings" });
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let t: string | null = null;
    try {
      t = sessionStorage.getItem("join-token");
      sessionStorage.removeItem("join-token");
    } catch {}
    if (!t) return;
    setToken(t);
    api
      .joinPreview(t)
      .then(setInfo)
      .catch((e) => setError((e as Error).message));
  }, []);

  if (!token) return null;
  const close = () => setToken(null);

  async function join() {
    setBusy(true);
    try {
      const res = await api.joinGroup(token!);
      await actions.refresh();
      if (res.status === "requested") {
        actions.toast("Your request to join has been sent to the group admin");
        close();
      } else {
        close();
        await actions.openConversation(res.conversation_id);
      }
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Modal title="" onClose={close} width={360}>
      {error ? (
        <div className="join-sheet">
          <div className="join-name">Can’t open this link</div>
          <div className="muted">{error}</div>
          <button className="btn primary" onClick={close}>
            OK
          </button>
        </div>
      ) : !info ? (
        <div className="join-sheet">
          <div className="spinner" />
        </div>
      ) : (
        <div className="join-sheet">
          <Avatar name={info.name} color={info.avatar_color} url={info.avatar_url} size={80} kind="group" />
          <div className="join-name">{info.name}</div>
          <div className="muted">
            Group · {info.member_count} {info.member_count === 1 ? "member" : "members"}
          </div>
          {info.description && <div className="join-desc">{info.description}</div>}
          {info.is_member ? (
            <button
              className="btn primary"
              onClick={async () => {
                close();
                await actions.openConversation(info.conversation_id);
              }}
            >
              Open group
            </button>
          ) : info.pending ? (
            <>
              <div className="muted small">Your request to join is waiting for an admin.</div>
              <button
                className="btn"
                onClick={async () => {
                  await api.cancelJoin(token);
                  actions.toast("Request cancelled");
                  close();
                }}
              >
                Cancel request
              </button>
            </>
          ) : (
            <>
              {info.requires_approval && (
                <div className="muted small">An admin of this group must approve your request before you can join.</div>
              )}
              <button className="btn primary" disabled={busy} onClick={join}>
                {info.requires_approval ? "Request to join" : "Join group"}
              </button>
              <button className="btn" onClick={close}>
                Cancel
              </button>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
