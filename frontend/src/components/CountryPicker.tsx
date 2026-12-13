"use client";
// "Country code" modal: search box + every country with its calling code.
import { useMemo, useState } from "react";
import { ChevronDown, Search } from "@/components/iconset";
import { COUNTRIES, type Country } from "@/lib/countries";
import { Modal } from "./ui";

export function CountryPickerModal({ onPick, onClose }: { onPick: (c: Country) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? COUNTRIES.filter((c) => c.name.toLowerCase().includes(t) || c.code.includes(t)) : COUNTRIES;
  }, [q]);
  return (
    <Modal title="Country code" onClose={onClose} width={380}>
      <div className="search" style={{ marginBottom: 10 }}>
        <Search size={16} className="lead" />
        <input
          autoFocus
          placeholder="Search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ height: 32 }}
          aria-label="Search countries"
        />
      </div>
      <div className="modal-inner" style={{ maxHeight: 420, overflowY: "auto" }}>
        {list.map((c) => (
          <button
            key={c.name}
            className="list-row"
            style={{ minHeight: 36, justifyContent: "space-between" }}
            onClick={() => {
              onPick(c);
              onClose();
            }}
          >
            <span>{c.name}</span>
            <span className="muted">{c.code}</span>
          </button>
        ))}
        {list.length === 0 && <div className="empty-note">No results</div>}
      </div>
    </Modal>
  );
}

/** The "Country code   +91 ⌄" button that opens the picker. */
export function CountryButton({ country, onChange }: { country: Country; onChange: (c: Country) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="country-btn"
        onClick={() => setOpen(true)}
        aria-label={`Country code ${country.code}`}
      >
        <span className="grow">Country code</span>
        <span>{country.code}</span>
        <ChevronDown size={18} />
      </button>
      {open && <CountryPickerModal onPick={onChange} onClose={() => setOpen(false)} />}
    </>
  );
}
