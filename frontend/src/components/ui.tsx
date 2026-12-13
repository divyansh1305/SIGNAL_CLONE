"use client";
// Reusable UI building blocks styled after Signal Desktop: popover menus (with
// submenus), modals, confirm dialogs, switches, dropdown pills and toasts.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, ChevronLeft, ChevronRight, X } from "@/components/iconset";
import { useApp } from "@/store/AppStore";

/** Floating panel anchored to a rect. Closes on outside click or Escape. */
export function Popover({
  anchor,
  onClose,
  children,
  align = "start",
  placement = "below",
  side,
  className = "",
}: {
  anchor: DOMRect;
  onClose: () => void;
  children: ReactNode;
  align?: "start" | "end" | "center";
  placement?: "below" | "above";
  side?: "left" | "right"; // for submenus: open beside the anchor
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    let left: number;
    let top: number;
    if (side) {
      left = side === "left" ? anchor.left - width - 4 : anchor.right + 4;
      if (left < 8) left = anchor.right + 4;
      if (left + width > window.innerWidth - 8) left = anchor.left - width - 4;
      top = anchor.top - 6;
    } else {
      left =
        align === "end"
          ? anchor.right - width
          : align === "center"
            ? anchor.left + anchor.width / 2 - width / 2
            : anchor.left;
      top = placement === "above" ? anchor.top - height - 6 : anchor.bottom + 6;
      if (top + height > window.innerHeight - 8) top = anchor.top - height - 6;
    }
    if (top < 8) top = 8;
    if (top + height > window.innerHeight - 8) top = Math.max(8, window.innerHeight - height - 8);
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    // The page is CSS-zoomed (desktop density + Appearance › Zoom level). Measurements above are in
    // screen pixels, but top/left of a zoomed element are applied in zoomed units, so convert back.
    const z = parseFloat(getComputedStyle(document.body).zoom || "1") || 1;
    setPos({ top: top / z, left: left / z });
  }, [anchor, align, placement, side]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (ref.current && !ref.current.contains(t) && !t.closest?.("[data-submenu]")) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    const t = setTimeout(() => document.addEventListener("mousedown", onDown), 0);
    document.addEventListener("keydown", onKey, true);
    return () => {
      clearTimeout(t);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={ref}
      className={`popover ${className}`}
      data-submenu={side ? "" : undefined}
      style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
      role="menu"
    >
      {children}
    </div>,
    document.body,
  );
}

export function MenuItem({
  icon,
  children,
  onClick,
  danger,
  checked,
  trail,
}: {
  icon?: ReactNode;
  children: ReactNode;
  onClick: () => void;
  danger?: boolean;
  checked?: boolean;
  trail?: ReactNode;
}) {
  return (
    <button className={`menu-item ${danger ? "danger" : ""}`} onClick={onClick} role="menuitem">
      {checked !== undefined && <span className="tick">{checked && <Check size={16} />}</span>}
      {icon}
      <span>{children}</span>
      {trail && <span className="trail">{trail}</span>}
    </button>
  );
}

/** A menu row that opens a nested menu on hover/click (e.g. Disappearing messages ›). */
export function SubMenu({
  icon,
  label,
  children,
}: {
  icon?: ReactNode;
  label: string;
  children: (close: () => void) => ReactNode;
}) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const ref = useRef<HTMLButtonElement>(null);
  const open = () => ref.current && setRect(ref.current.getBoundingClientRect());
  return (
    <>
      <button
        ref={ref}
        className={`menu-item ${rect ? "open" : ""}`}
        onMouseEnter={open}
        onClick={open}
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={!!rect}
      >
        {icon}
        <span>{label}</span>
        <span className="trail">
          <ChevronRight size={16} />
        </span>
      </button>
      {rect && (
        <Popover anchor={rect} side="left" onClose={() => setRect(null)}>
          {children(() => setRect(null))}
        </Popover>
      )}
    </>
  );
}

export function MenuSeparator() {
  return <div className="menu-sep" />;
}

export function useEscape(onEscape: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onEscape();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onEscape]);
}

/** Signal-style modal: centred small title, close (×) on the right, optional back (‹) on the left. */
export function Modal({
  title,
  onClose,
  onBack,
  children,
  footer,
  width,
  bodyClass = "",
}: {
  title?: string;
  onClose: () => void;
  onBack?: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
  bodyClass?: string;
}) {
  useEscape(onClose);
  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="modal"
        role="dialog"
        aria-modal
        aria-label={title}
        style={width ? { maxWidth: width } : undefined}
      >
        <div className="modal-header">
          {onBack && (
            <button className="icon-btn back" onClick={onBack} aria-label="Back">
              <ChevronLeft size={20} />
            </button>
          )}
          {title && <h3>{title}</h3>}
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        <div className={`modal-body ${bodyClass}`}>{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export type DialogButton = { label: string; onClick: () => void; kind?: "primary" | "danger" | "plain" };

/** Confirmation dialog: bold title, grey text, buttons on the right (Signal's ConfirmationDialog). */
export function Dialog({
  title,
  text,
  buttons,
  onClose,
}: {
  title?: string;
  text?: ReactNode;
  buttons: DialogButton[];
  onClose: () => void;
}) {
  useEscape(onClose);
  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal dialog" role="alertdialog" aria-modal aria-label={title}>
        {title && <h3>{title}</h3>}
        {text && <p>{text}</p>}
        <div className="buttons">
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          {buttons.map((b) => (
            <button
              key={b.label}
              className={`btn ${b.kind === "danger" ? "destructive" : b.kind === "plain" ? "" : "primary"}`}
              onClick={() => {
                b.onClick();
                onClose();
              }}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <label className="switch">
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-label={label}
      />
      <span />
    </label>
  );
}

/** Grey pill that opens a small menu of options ("Off ⌄", "System ⌄", "100% ⌄"). */
export function SelectPill<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  const a = useAnchor();
  const current = options.find((o) => o.value === value);
  return (
    <>
      <button className="select-pill" onClick={a.open} aria-label={label} aria-haspopup="menu">
        {current?.label ?? String(value)} <ChevronDown size={16} />
      </button>
      {a.rect && (
        <Popover anchor={a.rect} onClose={a.close} align="end">
          {options.map((o) => (
            <MenuItem
              key={String(o.value)}
              checked={o.value === value}
              onClick={() => {
                a.close();
                onChange(o.value);
              }}
            >
              {o.label}
            </MenuItem>
          ))}
        </Popover>
      )}
    </>
  );
}

export function Toasts() {
  const { state } = useApp();
  return (
    <div className="toasts" aria-live="polite">
      {state.toasts.map((t) => (
        <div key={t.id} className="toast">
          <span>{t.text}</span>
          {t.action && <button onClick={t.action.run}>{t.action.label}</button>}
        </div>
      ))}
    </div>
  );
}

/** Returns [rect, open(e), close] for anchoring a popover to the clicked element. */
export function useAnchor() {
  const [rect, setRect] = useState<DOMRect | null>(null);
  return {
    rect,
    open: (e: { currentTarget: Element }) => setRect(e.currentTarget.getBoundingClientRect()),
    openAt: (r: DOMRect) => setRect(r),
    close: () => setRect(null),
  };
}
