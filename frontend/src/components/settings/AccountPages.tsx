"use client";
// Account pages: Delete account, Linked devices and the "Link new device" dialog.
import { useEffect, useState } from "react";
import { Monitor, MonitorSmartphone, Smartphone } from "@/components/iconset";
import { api } from "@/lib/api";
import { fullDate, lastSeen } from "@/lib/format";
import { DEFAULT_COUNTRY } from "@/lib/countries";
import { CountryButton } from "../CountryPicker";
import { useApp } from "@/store/AppStore";
import { Dialog, Modal } from "../ui";
import { Top, type Page } from "./shared";

export function DeleteAccountPage({ go }: { go: (p: Page) => void }) {
  const { state, actions } = useApp();
  const me = state.me!;
  const [country, setCountry] = useState(DEFAULT_COUNTRY);
  const [number, setNumber] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const full = country.code + number.replace(/\D/g, "");
  async function remove() {
    try {
      await actions.deleteAccount(full);
    } catch (e) {
      setConfirm(false);
      setError((e as Error).message);
    }
  }
  return (
    <>
      <Top title="Delete account" onBack={() => go("account")} />
      <div className="page">
        <div className="page-inner">
          <div className="delete-account">
            <p className="lead">Deleting your account will:</p>
            <ul>
              <li>Delete your account info and profile photo</li>
              <li>Delete all your messages from this account’s chat list</li>
              <li>Remove you from all groups</li>
              <li>Free your phone number and username</li>
            </ul>
            <p className="muted">Messages you already sent stay with the people who received them.</p>
            <label className="field-label">Enter your phone number</label>
            <div className="phone-input">
              <CountryButton country={country} onChange={setCountry} />
              <input
                inputMode="tel"
                placeholder="Phone number"
                value={number}
                onChange={(e) => (setNumber(e.target.value), setError(""))}
                aria-label="Phone number"
              />
            </div>
            {error && <div className="field-error">{error}</div>}
            <button
              className="btn destructive"
              disabled={number.replace(/\D/g, "").length < 6}
              onClick={() =>
                full === me.phone ? setConfirm(true) : setError("That number doesn't match your account")
              }
            >
              Delete account
            </button>
          </div>
        </div>
      </div>
      {confirm && (
        <Dialog
          title="Delete account?"
          text="This will delete your account and remove you from all groups. This can’t be undone."
          onClose={() => setConfirm(false)}
          buttons={[{ label: "Delete account", kind: "danger", onClick: remove }]}
        />
      )}
    </>
  );
}

/** Appearance > Chat color: the colour of your outgoing bubbles. */
export function LinkedDevicesPage() {
  const { actions } = useApp();
  const [devices, setDevices] = useState<Awaited<ReturnType<typeof api.devices>>>([]);
  const [linking, setLinking] = useState(false);
  const [unlink, setUnlink] = useState<{ id: number; name: string } | null>(null);
  const load = () =>
    api
      .devices()
      .then(setDevices)
      .catch(() => {});
  useEffect(() => {
    load();
    // Opened from a scanned QR code (/link/<code>): start linking with the code filled in.
    try {
      if (sessionStorage.getItem("link-code")) setLinking(true);
    } catch {}
  }, []);
  return (
    <>
      <Top title="Linked devices" />
      <div className="page">
        <div className="page-inner cards">
          <div className="linked-hero">
            <MonitorSmartphone size={44} />
            <div className="muted">
              Use the app on another phone, tablet or computer. Your account stays the same on all of them.
            </div>
            <button className="btn primary" onClick={() => setLinking(true)}>
              Link new device
            </button>
          </div>
          <div>
            <div className="card-title">My linked devices</div>
            <div className="card">
              {devices.map((d) => (
                <div key={d.id} className="row">
                  <span className="ico">
                    {/iPhone|Android|iPad/.test(d.device_name) ? <Smartphone size={18} /> : <Monitor size={18} />}
                  </span>
                  <span className="grow">
                    <div className="label">
                      {d.device_name}
                      {d.current && <span className="muted"> · This device</span>}
                    </div>
                    <div className="desc">
                      Linked {fullDate(d.created_at)} · Last active{" "}
                      {lastSeen(d.last_active_at).replace(/^Last seen /i, "")}
                    </div>
                  </span>
                  {!d.current && (
                    <button className="btn small" onClick={() => setUnlink({ id: d.id, name: d.device_name })}>
                      Unlink
                    </button>
                  )}
                </div>
              ))}
            </div>
            <div className="card-note">
              Messages are synced to every linked device. Unlinking signs that device out right away.
            </div>
          </div>
        </div>
      </div>
      {linking && <LinkDeviceModal onClose={() => setLinking(false)} onLinked={load} />}
      {unlink && (
        <Dialog
          title={`Unlink “${unlink.name}”?`}
          text="By unlinking this device, it will no longer be able to send or receive messages."
          onClose={() => setUnlink(null)}
          buttons={[
            {
              label: "Unlink",
              kind: "danger",
              onClick: async () => {
                await api.unlinkDevice(unlink.id);
                setUnlink(null);
                load();
                actions.toast("Device unlinked");
              },
            },
          ]}
        />
      )}
    </>
  );
}

export function LinkDeviceModal({ onClose, onLinked }: { onClose: () => void; onLinked: () => void }) {
  const { actions } = useApp();
  const [code, setCode] = useState(() => {
    try {
      const c = sessionStorage.getItem("link-code") ?? "";
      sessionStorage.removeItem("link-code");
      return c;
    } catch {
      return "";
    }
  });
  const [device, setDevice] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const formatted = clean.length === 8 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;

  async function check() {
    setErr("");
    try {
      setDevice((await api.devicePreview(formatted)).device_name);
    } catch (e) {
      setErr((e as Error).message);
    }
  }
  async function link() {
    setBusy(true);
    try {
      const r = await api.linkApprove(formatted);
      actions.toast(`${r.device_name} linked`);
      onLinked();
      onClose();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <Modal
      title={device ? "Link this device?" : "Link new device"}
      onClose={onClose}
      width={380}
      footer={
        device ? (
          <button className="btn primary" disabled={busy} onClick={link}>
            Link device
          </button>
        ) : (
          <button className="btn primary" disabled={clean.length !== 8} onClick={check}>
            Continue
          </button>
        )
      }
    >
      {device ? (
        <div className="link-confirm">
          <Monitor size={36} />
          <div className="label">{device}</div>
          <div className="muted small">This device will be able to see your chats and send messages as you.</div>
        </div>
      ) : (
        <div className="link-form">
          <div className="muted small">
            On the new device choose <b>Restore or Transfer Account › I have my old phone</b>, then enter the code it
            shows (or scan its QR code with this phone’s camera).
          </div>
          <input
            className="text-input code-input"
            placeholder="XXXX-XXXX"
            value={formatted}
            autoFocus
            maxLength={9}
            onChange={(e) => (setCode(e.target.value), setErr(""))}
            onKeyDown={(e) => e.key === "Enter" && clean.length === 8 && check()}
            aria-label="Code from the new device"
          />
        </div>
      )}
      {err && <div className="field-error">{err}</div>}
    </Modal>
  );
}
