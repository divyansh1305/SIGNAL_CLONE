"use client";
/**
 * Registration, following Signal's iPhone onboarding screen by screen:
 *
 *   Welcome ─ Continue ──────────────▶ Your Phone Number ─ Next ─▶ "Phone Number Confirmation" sheet
 *      └─ Restore or Transfer Account ─▶ sheet: I have my old phone (QR) / I don't have my old phone (→ phone)
 *   Yes ─▶ Restore or Transfer Account (4 options) ─ Register without Transferring ─▶ Verification code
 *   ─▶ Create your PIN ─▶ Confirm your PIN ─▶ Set up your profile ─▶ Chats
 *
 * Verification is mocked (the code is always 123456). Restoring backups and transferring from an
 * old phone are shown but not available, like calls and stories. Returning users skip PIN and profile.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Camera,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Clock3,
  Folder,
  MoreHorizontal,
  QrCode,
  Smartphone,
  SmartphoneNfc,
  UserRound,
  UsersRound,
  X,
} from "@/components/iconset";
import QRCode from "qrcode";
import { api, ApiError } from "@/lib/api";
import { DEFAULT_COUNTRY, type Country } from "@/lib/countries";
import { useApp } from "@/store/AppStore";
import Avatar from "../Avatar";
import { CountryPickerModal } from "../CountryPicker";
import { Modal } from "../ui";

const DEMO = [
  { phone: "9000000001", name: "Aarav Sharma", color: "A110" },
  { phone: "9000000002", name: "Diya Patel", color: "A150" },
  { phone: "9000000003", name: "Kabir Singh", color: "A170" },
];

type Step = "welcome" | "qr" | "restore" | "phone" | "code" | "pin" | "pinConfirm" | "profile";

/** "+91 82228 38080": groups the national number like Signal does for India (5 + 5), otherwise in 3s/4s. */
function prettyPhone(code: string, digits: string) {
  if (code === "+91" && digits.length === 10) return `${code} ${digits.slice(0, 5)} ${digits.slice(5)}`;
  return `${code} ${digits.replace(/(\d{3})(?=\d{4,})/g, "$1 ")}`.trim();
}

export default function Onboarding() {
  const { state } = useApp();
  const needsSetup = state.status === "needsProfile";
  const [step, setStep] = useState<Step>(needsSetup ? (state.me?.has_pin ? "profile" : "pin") : "welcome");
  const [country, setCountry] = useState<Country>(DEFAULT_COUNTRY);
  const [number, setNumber] = useState("");
  const [phone, setPhone] = useState(""); // E.164 sent to the server
  const [pin, setPin] = useState({ value: "", alphanumeric: false });

  useEffect(() => {
    if (state.status === "needsProfile" && (step === "welcome" || step === "code")) {
      setStep(state.me?.has_pin ? "profile" : "pin");
    }
  }, [state.status, state.me, step]);

  const digits = number.replace(/\D/g, "");
  return (
    <div className="ob">
      {step === "welcome" && (
        <Welcome onContinue={() => setStep("phone")} onPhoneless={() => setStep("phone")} onQr={() => setStep("qr")} />
      )}
      {step === "qr" && <TransferQr onCancel={() => setStep("welcome")} />}
      {step === "phone" && (
        <PhoneNumber
          country={country}
          setCountry={setCountry}
          number={number}
          setNumber={setNumber}
          onClose={() => setStep("welcome")}
          onConfirmed={(full, demo) => {
            setPhone(full);
            setStep(demo ? "code" : "restore");
          }}
        />
      )}
      {step === "restore" && (
        <RestoreOptions
          onRegister={() => setStep("code")}
          onTransfer={() => setStep("qr")}
          onBack={() => setStep("phone")}
        />
      )}
      {step === "code" && (
        <VerificationCode
          phone={phone}
          pretty={prettyPhone(country.code, digits)}
          onWrongNumber={() => setStep("phone")}
        />
      )}
      {step === "pin" && (
        <CreatePin
          initial={pin}
          onNext={(p) => {
            setPin(p);
            setStep("pinConfirm");
          }}
          onSkip={() => setStep("profile")}
        />
      )}
      {step === "pinConfirm" && (
        <ConfirmPin pin={pin} onBack={() => setStep("pin")} onDone={() => setStep("profile")} />
      )}
      {step === "profile" && <ProfileSetup />}
    </div>
  );
}

// ------------------------------------------------------------------ shared bits

function TopBar({ left, right }: { left?: ReactNode; right?: ReactNode }) {
  return (
    <div className="ob-top">
      <div>{left}</div>
      <div className="ob-top-right">{right}</div>
    </div>
  );
}

function Sheet({ children, onClose, label }: { children: ReactNode; onClose: () => void; label: string }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="ob-sheet-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="ob-sheet" role="dialog" aria-modal aria-label={label}>
        {children}
      </div>
    </div>
  );
}

function OptionCard({
  icon,
  title,
  desc,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  desc: string;
  onClick: () => void;
}) {
  return (
    <button className="ob-option" onClick={onClick}>
      <span className="ob-option-icon">{icon}</span>
      <span className="grow">
        <span className="t">{title}</span>
        <span className="d">{desc}</span>
      </span>
      <ChevronRight size={20} className="chev" />
    </button>
  );
}

function InfoModal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Modal title={title} onClose={onClose} width={400}>
      <div className="muted" style={{ fontSize: 14, lineHeight: 1.5 }}>
        {children}
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ Welcome

/** Original illustration (not Signal's artwork): a phone with chat bubbles, a person waving and a paper plane. */
function WelcomeArt() {
  return (
    <svg
      className="ob-art"
      viewBox="0 0 320 300"
      role="img"
      aria-label="A person waving next to a phone full of messages"
    >
      <circle cx="160" cy="150" r="128" fill="#16233f" />
      <path d="M40 70 l34 -14 -10 30 -8 -10z" fill="#e8eefc" />
      <path d="M64 86 q-30 30 -10 60" stroke="#e8eefc" strokeWidth="2" strokeDasharray="4 6" fill="none" />
      <rect x="92" y="40" width="120" height="226" rx="22" fill="#e9edf5" />
      <rect x="100" y="52" width="104" height="202" rx="15" fill="#2c6bed" />
      <rect x="138" y="46" width="28" height="4" rx="2" fill="#c3cad8" />
      <rect x="110" y="72" width="62" height="20" rx="10" fill="#fff" opacity="0.9" />
      <rect x="132" y="100" width="62" height="20" rx="10" fill="#9cc0ff" />
      <rect x="110" y="128" width="48" height="20" rx="10" fill="#fff" opacity="0.9" />
      <rect x="140" y="156" width="54" height="20" rx="10" fill="#9cc0ff" />
      <rect x="110" y="184" width="70" height="20" rx="10" fill="#fff" opacity="0.9" />
      <circle cx="122" cy="230" r="7" fill="#fff" opacity="0.6" />
      <circle cx="140" cy="230" r="7" fill="#fff" opacity="0.6" />
      <circle cx="158" cy="230" r="7" fill="#fff" opacity="0.6" />
      {/* person */}
      <path d="M232 268 l6 -70 h28 l6 70z" fill="#1d6b72" />
      <path d="M226 150 q22 -12 44 0 l8 58 h-60z" fill="#f2a33a" />
      <path d="M268 156 q24 -24 22 -58" stroke="#f2a33a" strokeWidth="12" strokeLinecap="round" fill="none" />
      <circle cx="291" cy="92" r="8" fill="#9a6a4b" />
      <path d="M230 160 q-18 22 -16 44" stroke="#f2a33a" strokeWidth="12" strokeLinecap="round" fill="none" />
      <circle cx="214" cy="208" r="7" fill="#9a6a4b" />
      <rect x="241" y="126" width="14" height="18" rx="5" fill="#9a6a4b" />
      <circle cx="248" cy="112" r="20" fill="#9a6a4b" />
      <path d="M228 108 q2 -26 26 -24 q20 4 14 26 q-6 -12 -20 -12 q-14 0 -20 10z" fill="#1b1f33" />
      <path d="M226 272 h22 M258 272 h22" stroke="#e9edf5" strokeWidth="8" strokeLinecap="round" />
    </svg>
  );
}

function Welcome({
  onContinue,
  onPhoneless,
  onQr,
}: {
  onContinue: () => void;
  onPhoneless: () => void;
  onQr: () => void;
}) {
  const [sheet, setSheet] = useState(false);
  const [terms, setTerms] = useState(false);
  return (
    <div className="ob-screen ob-welcome">
      <div className="ob-welcome-art">
        <WelcomeArt />
      </div>
      <h1 className="ob-tagline">
        Private by default.
        <br />
        Personal in every message.
      </h1>
      <p className="ob-small">An independent demo messaging app</p>
      <button className="ob-link-strong" onClick={() => setTerms(true)}>
        Terms &amp; Privacy Policy
      </button>
      <div className="ob-bottom">
        <button className="ob-btn primary" onClick={onContinue}>
          Continue
        </button>
        <button className="ob-btn dark" onClick={() => setSheet(true)}>
          Restore or Transfer Account
        </button>
      </div>
      {sheet && (
        <Sheet label="Restore or transfer" onClose={() => setSheet(false)}>
          <div className="ob-grabber" />
          <OptionCard
            icon={<QrCode size={30} />}
            title="I have my old phone"
            desc="Scan a QR code from your current account to get started quickly"
            onClick={onQr}
          />
          <OptionCard
            icon={<SmartphoneNfc size={30} />}
            title="I don't have my old phone"
            desc="Or you're reinstalling on the same device"
            onClick={onPhoneless}
          />
        </Sheet>
      )}
      {terms && (
        <InfoModal title="Terms & Privacy Policy" onClose={() => setTerms(false)}>
          This is a student project that recreates a messaging app’s design for an SDE assignment. Phone verification
          and end-to-end encryption are simulated, and messages are stored on the demo server. Don’t share anything
          private.
        </InfoModal>
      )}
    </div>
  );
}

/**
 * "I have my old phone": link this browser to an account that is already signed in elsewhere.
 * Shows a QR code + pairing code; the signed-in device approves it in Settings > Linked devices.
 */
function TransferQr({ onCancel }: { onCancel: () => void }) {
  const { actions } = useApp();
  const [svg, setSvg] = useState("");
  const [link, setLink] = useState<{ code: string; secret: string } | null>(null);
  const [expired, setExpired] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let stop = false;
    setExpired(false);
    api
      .linkStart()
      .then((l) => {
        if (stop) return;
        setLink(l);
        return QRCode.toString(`${window.location.origin}/link/${l.code}`, {
          type: "svg",
          margin: 0,
          errorCorrectionLevel: "M",
          color: { dark: "#2c58c9", light: "#ffffff" },
        }).then((x) => !stop && setSvg(x));
      })
      .catch(() => {});
    return () => {
      stop = true;
    };
  }, [attempt]);

  // Wait for the other device to approve.
  useEffect(() => {
    if (!link) return;
    const t = setInterval(async () => {
      try {
        const r = await api.linkPoll(link.secret);
        if (r.status === "approved" && r.token && r.user) {
          clearInterval(t);
          await actions.signedIn(r.token, r.user, false);
        } else if (r.status === "expired") {
          clearInterval(t);
          setExpired(true);
        }
      } catch {}
    }, 2000);
    return () => clearInterval(t);
  }, [link, actions]);

  return (
    <div className="ob-screen ob-qr">
      <h1 className="ob-title">Scan this code with your old device</h1>
      <div className={`qr-frame ${expired ? "expired" : ""}`}>
        <div className="qr-inner" dangerouslySetInnerHTML={{ __html: svg }} />
      </div>
      {link && (
        <div className="link-code" aria-label="Pairing code">
          {link.code}
        </div>
      )}
      {expired ? (
        <button className="ob-link-strong blue" onClick={() => setAttempt((a) => a + 1)}>
          Code expired — get a new code
        </button>
      ) : (
        <ul className="qr-steps">
          <li>
            <Smartphone size={20} /> Open the app on your other device
          </li>
          <li>
            <Camera size={20} /> Go to Settings › Linked devices › Link new device
          </li>
          <li>
            <QrCode size={20} /> Scan this code, or type the code above
          </li>
        </ul>
      )}
      <button className="ob-btn dark narrow" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}

// ------------------------------------------------------------------ Phone number

function PhoneNumber({
  country,
  setCountry,
  number,
  setNumber,
  onClose,
  onConfirmed,
}: {
  country: Country;
  setCountry: (c: Country) => void;
  number: string;
  setNumber: (v: string) => void;
  onClose: () => void;
  onConfirmed: (fullPhone: string, demo: boolean) => void;
}) {
  const [picker, setPicker] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [menu, setMenu] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const digits = number.replace(/\D/g, "");
  const valid = digits.length >= 6 && digits.length <= 14;

  async function request(full: string, demo = false) {
    setError("");
    setBusy(true);
    try {
      const res = await api.requestCode(full);
      onConfirmed(res.phone, demo);
    } catch (e) {
      setConfirm(false);
      setError(e instanceof ApiError ? e.message : "Can’t reach the server. Is the backend running?");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ob-screen">
      <TopBar
        left={
          <button className="ob-circle" onClick={onClose} aria-label="Close">
            <X size={22} strokeWidth={2.4} />
          </button>
        }
        right={
          <>
            <button className="ob-circle" onClick={() => setMenu(true)} aria-label="More options">
              <MoreHorizontal size={22} />
            </button>
            <button
              className={`ob-pill ${valid ? "active" : ""}`}
              disabled={!valid || busy}
              onClick={() => setConfirm(true)}
            >
              Next
            </button>
          </>
        }
      />
      <h1 className="ob-title">Your Phone Number</h1>
      <p className="ob-sub">Enter your phone number to get started.</p>
      <form
        className="ob-phone-field"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) setConfirm(true);
        }}
      >
        <button
          type="button"
          className="ob-cc"
          onClick={() => setPicker(true)}
          aria-label={`Country code ${country.name}`}
        >
          {country.code} <ChevronDown size={16} />
        </button>
        <span className="ob-sep" />
        <input
          inputMode="tel"
          autoComplete="tel-national"
          autoFocus
          placeholder="Your phone number"
          value={number}
          onChange={(e) => (setNumber(e.target.value), setError(""))}
          aria-label="Phone number"
        />
      </form>
      {error && <div className="ob-error">{error}</div>}

      <div className="demo-list">
        <div className="demo-title">Demo accounts</div>
        {DEMO.map((d) => (
          <button
            type="button"
            key={d.phone}
            className="list-row"
            onClick={() => {
              setCountry(DEFAULT_COUNTRY);
              setNumber(d.phone);
              request(`+91${d.phone}`, true);
            }}
          >
            <Avatar name={d.name} color={d.color} size={32} />
            <span className="grow">{d.name}</span>
            <span className="muted">+91 {d.phone}</span>
          </button>
        ))}
      </div>

      {picker && (
        <CountryPickerModal
          onPick={(c) => {
            setCountry(c);
            setPicker(false);
          }}
          onClose={() => setPicker(false)}
        />
      )}
      {menu && (
        <InfoModal title="Proxy" onClose={() => setMenu(false)}>
          A proxy helps you connect when the service is blocked where you are. This demo connects directly to its own
          server, so no proxy is needed.
        </InfoModal>
      )}
      {confirm && (
        <Sheet label="Phone number confirmation" onClose={() => setConfirm(false)}>
          <div className="ob-confirm">
            <strong>
              Phone Number Confirmation:
              <br />
              {prettyPhone(country.code, digits)}
            </strong>
            <p>We may need to send a verification code to this number. Is the phone number above correct?</p>
            <button className="ob-btn sheet" disabled={busy} onClick={() => request(country.code + digits)}>
              {busy ? "Please wait…" : "Yes"}
            </button>
            <button className="ob-btn sheet" onClick={() => setConfirm(false)}>
              Edit
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

function RestoreOptions({
  onRegister,
  onTransfer,
  onBack,
}: {
  onRegister: () => void;
  onTransfer: () => void;
  onBack: () => void;
}) {
  const [unavailable, setUnavailable] = useState<string | null>(null);
  return (
    <div className="ob-screen">
      <TopBar
        left={
          <button className="ob-circle" onClick={onBack} aria-label="Back">
            <X size={22} strokeWidth={2.4} />
          </button>
        }
      />
      <h1 className="ob-title">
        Restore or
        <br />
        Transfer Account
      </h1>
      <p className="ob-sub">Choose how you'd like to restore your message history and account data.</p>
      <div className="ob-options">
        <OptionCard
          icon={<SmartphoneNfc size={34} />}
          title="Transfer from Device"
          desc="Transfer your account and messages from your old device"
          onClick={onTransfer}
        />
        <OptionCard
          icon={<Clock3 size={34} />}
          title="Restore Secure Backup"
          desc="Restore your account and messages from your backup"
          onClick={() => setUnavailable("Secure backups")}
        />
        <OptionCard
          icon={<Folder size={34} />}
          title="Restore On-Device Backup"
          desc="Restore your account and messages from a folder saved on your device"
          onClick={() => setUnavailable("On-device backups")}
        />
        <OptionCard
          icon={<CircleCheck size={34} />}
          title="Register without Transferring"
          desc="Continue without transferring your messages and media"
          onClick={onRegister}
        />
      </div>
      {unavailable && (
        <InfoModal title="Coming soon" onClose={() => setUnavailable(null)}>
          {unavailable} aren’t available in this demo. Choose “Register without Transferring” to continue.
        </InfoModal>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Verification code

function VerificationCode({
  phone,
  pretty,
  onWrongNumber,
}: {
  phone: string;
  pretty: string;
  onWrongNumber: () => void;
}) {
  const { actions } = useApp();
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(60);
  const [sent, setSent] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function verify(c: string) {
    setErr("");
    setBusy(true);
    try {
      const res = await api.verify(phone, c);
      await actions.signedIn(res.token, res.user, res.needs_profile);
    } catch (e) {
      setErr((e as Error).message);
      setCode("");
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  function onChange(v: string) {
    const c = v.replace(/\D/g, "").slice(0, 6);
    setCode(c);
    setErr("");
    if (c.length === 6) verify(c);
  }

  const timer = `0:${String(wait).padStart(2, "0")}`;
  const resend = (how: string) => {
    api.requestCode(phone).catch(() => {});
    setWait(60);
    setSent(how);
  };

  return (
    <div className="ob-screen ob-code" onClick={() => inputRef.current?.focus()}>
      <TopBar />
      <h1 className="ob-title">Verification code</h1>
      <p className="ob-sub">Enter the code we sent to {pretty || phone}</p>
      <button className="ob-link-strong blue" onClick={onWrongNumber}>
        Wrong number?
      </button>
      <label className="code-slots" aria-label="Verification code">
        <input
          ref={inputRef}
          className="code-hidden"
          value={code}
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          disabled={busy}
          onChange={(e) => onChange(e.target.value)}
          aria-label="Verification code"
        />
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className={`slot ${i === 3 ? "gap" : ""} ${i === code.length ? "caret" : ""}`}>
            {code[i] ?? ""}
          </span>
        ))}
      </label>
      {err && <div className="ob-error center">{err}</div>}
      {sent && !err && <div className="ob-small">A new code was sent by {sent}. (Demo code: 123456)</div>}
      <button className="ob-demo-code" onClick={() => onChange("123456")}>
        Fill demo code
      </button>
      <div className="ob-resend">
        <button disabled={wait > 0} onClick={() => resend("SMS")}>
          {wait > 0 ? `Resend Code in ${timer}` : "Resend Code"}
        </button>
        <button disabled={wait > 0} onClick={() => resend("voice call")}>
          {wait > 0 ? `Call Me in ${timer}` : "Call Me"}
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ PIN

function PinField({
  value,
  onChange,
  alphanumeric,
  onEnter,
}: {
  value: string;
  onChange: (v: string) => void;
  alphanumeric: boolean;
  onEnter: () => void;
}) {
  return (
    <input
      className="ob-pin"
      type="password"
      autoFocus
      inputMode={alphanumeric ? "text" : "numeric"}
      autoComplete="new-password"
      value={value}
      aria-label="PIN"
      onChange={(e) => onChange(alphanumeric ? e.target.value : e.target.value.replace(/\D/g, ""))}
      onKeyDown={(e) => e.key === "Enter" && onEnter()}
    />
  );
}

function CreatePin({
  initial,
  onNext,
  onSkip,
}: {
  initial: { value: string; alphanumeric: boolean };
  onNext: (p: { value: string; alphanumeric: boolean }) => void;
  onSkip: () => void;
}) {
  const [value, setValue] = useState("");
  const [alphanumeric, setAlphanumeric] = useState(initial.alphanumeric);
  const [menu, setMenu] = useState(false);
  const [learn, setLearn] = useState(false);
  const ok = value.length >= 4;
  const next = () => ok && onNext({ value, alphanumeric });
  return (
    <div className="ob-screen">
      <TopBar
        left={
          <button className="ob-circle" onClick={() => setMenu(true)} aria-label="More options">
            <MoreHorizontal size={22} />
          </button>
        }
        right={
          <button className={`ob-pill ${ok ? "active" : ""}`} disabled={!ok} onClick={next}>
            Next
          </button>
        }
      />
      <h1 className="ob-title">Create your PIN</h1>
      <p className="ob-sub">
        PINs can help you restore your account and keep your info encrypted.{" "}
        <button className="ob-inline-link" onClick={() => setLearn(true)}>
          Learn More
        </button>
      </p>
      <PinField value={value} onChange={setValue} alphanumeric={alphanumeric} onEnter={next} />
      <p className="ob-hint">{alphanumeric ? "PIN must be at least 4 characters" : "PIN must be at least 4 digits"}</p>
      <button
        className="ob-link-strong blue ob-pin-switch"
        onClick={() => {
          setAlphanumeric((a) => !a);
          setValue("");
        }}
      >
        {alphanumeric ? "Create Numeric PIN" : "Create Alphanumeric PIN"}
      </button>
      {menu && (
        <Modal title="PIN options" onClose={() => setMenu(false)} width={360}>
          <button className="row" onClick={onSkip} style={{ width: "100%" }}>
            <span className="grow" style={{ textAlign: "left" }}>
              <div className="label">Skip PIN</div>
              <div className="desc">You can create a PIN later. Without one you can’t restore your account.</div>
            </span>
          </button>
        </Modal>
      )}
      {learn && (
        <InfoModal title="About PINs" onClose={() => setLearn(false)}>
          Your PIN protects your account when you re-register. Only a salted hash of it is stored on the server, so
          nobody can read it back.
        </InfoModal>
      )}
    </div>
  );
}

function ConfirmPin({
  pin,
  onBack,
  onDone,
}: {
  pin: { value: string; alphanumeric: boolean };
  onBack: () => void;
  onDone: () => void;
}) {
  const { actions } = useApp();
  const [value, setValue] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function next() {
    if (value.length < 4) return;
    if (value !== pin.value) {
      setErr("PINs don’t match. Try again.");
      setValue("");
      return;
    }
    setBusy(true);
    try {
      await actions.setPin(pin.value, pin.alphanumeric);
      onDone();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <div className="ob-screen">
      <TopBar
        left={
          <button className="ob-circle" onClick={onBack} aria-label="Back">
            <X size={22} strokeWidth={2.4} />
          </button>
        }
        right={
          <button
            className={`ob-pill ${value.length >= 4 ? "active" : ""}`}
            disabled={value.length < 4 || busy}
            onClick={next}
          >
            Next
          </button>
        }
      />
      <h1 className="ob-title">Confirm your PIN</h1>
      <p className="ob-sub">Re-enter the PIN you just created.</p>
      <PinField
        value={value}
        onChange={(v) => (setValue(v), setErr(""))}
        alphanumeric={pin.alphanumeric}
        onEnter={next}
      />
      <p className={`ob-hint ${err ? "error" : ""}`}>{err || " "}</p>
    </div>
  );
}

// ------------------------------------------------------------------ Profile

function ProfileSetup() {
  const { actions } = useApp();
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [findable, setFindable] = useState(true);
  const [sheet, setSheet] = useState(false);
  const [learn, setLearn] = useState(false);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const name = `${first.trim()} ${last.trim()}`.trim();

  async function pickPhoto(f?: File) {
    if (!f) return;
    try {
      setPhoto((await api.upload(f)).url);
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  async function save() {
    if (!first.trim()) return;
    setSaving(true);
    try {
      await actions.finishProfile({
        display_name: name,
        avatar_url: photo,
        ...(findable ? {} : { phone_sharing: "nobody", discoverable_by_phone: false }),
      });
    } catch (e) {
      setErr((e as Error).message);
      setSaving(false);
    }
  }

  return (
    <div className="ob-screen">
      <TopBar
        right={
          <button
            className={`ob-pill ${first.trim() ? "active" : ""}`}
            disabled={!first.trim() || saving}
            onClick={save}
          >
            Next
          </button>
        }
      />
      <h1 className="ob-title">Set up your profile</h1>
      <p className="ob-sub">
        Profiles are visible to people you message, contacts, and groups.{" "}
        <button className="ob-inline-link" onClick={() => setLearn(true)}>
          Learn More
        </button>
      </p>
      <button className="ob-avatar" onClick={() => fileRef.current?.click()} aria-label="Set profile photo">
        {photo ? (
          <Avatar name={name || "?"} url={photo} size={58} />
        ) : (
          <span className="ob-avatar-empty">
            <UserRound size={44} />
          </span>
        )}
        <span className="ob-avatar-cam">
          <Camera size={14} />
        </span>
      </button>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => pickPhoto(e.target.files?.[0])} />
      <form
        className="ob-group"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <input
          placeholder="First Name"
          value={first}
          onChange={(e) => setFirst(e.target.value)}
          autoFocus
          maxLength={26}
          aria-label="First Name"
        />
        <input
          placeholder="Last Name"
          value={last}
          onChange={(e) => setLast(e.target.value)}
          maxLength={26}
          aria-label="Last Name"
        />
        <button hidden />
      </form>
      {err && <div className="ob-error">{err}</div>}
      <button className="ob-find" onClick={() => setSheet(true)}>
        <UsersRound size={26} />
        <span className="grow">
          <span className="t">Who can find me by number?</span>
          <span className="d">{findable ? "Everybody" : "Nobody"}</span>
        </span>
        <ChevronRight size={20} className="chev" />
      </button>
      {sheet && (
        <Sheet label="Who can find me by number?" onClose={() => setSheet(false)}>
          <div className="ob-sheet-title">Who can find me by number?</div>
          {[
            { v: true, t: "Everybody", d: "Anyone who has your phone number can find you and start a chat." },
            { v: false, t: "Nobody", d: "Your number is hidden and nobody can find you with it." },
          ].map((o) => (
            <button
              key={o.t}
              className="ob-radio"
              role="radio"
              aria-checked={findable === o.v}
              onClick={() => {
                setFindable(o.v);
                setSheet(false);
              }}
            >
              <span className={`radio ${findable === o.v ? "on" : ""}`} />
              <span className="grow">
                <span className="t">{o.t}</span>
                <span className="d">{o.d}</span>
              </span>
            </button>
          ))}
        </Sheet>
      )}
      {learn && (
        <InfoModal title="Your profile" onClose={() => setLearn(false)}>
          Your name and photo are shown to people you message, your contacts and the groups you’re in. You can change
          them any time in Settings.
        </InfoModal>
      )}
    </div>
  );
}
