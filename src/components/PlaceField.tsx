import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { searchPlaces } from "../lib/geocode";
import { isAbort } from "../lib/http";
import type { Place } from "../types";

type Props = {
  id: string;
  label: string;
  text: string;
  place: Place | null;
  placeholder: string;
  bias: { lat: number; lon: number } | null;
  onText: (text: string) => void;
  onPlace: (place: Place | null) => void;
};

export function PlaceField({ id, label, text, place, placeholder, bias, onText, onPlace }: Props) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Place[]>([]);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [menuBox, setMenuBox] = useState<{ top: number; left: number; width: number } | null>(null);
  const biasLat = bias?.lat ?? null;
  const biasLon = bias?.lon ?? null;

  useEffect(() => {
    const trimmed = text.trim();
    if (trimmed.length < 2 || (place && place.label === text)) {
      setItems([]);
      setOpen(false);
      setHint(null);
      setBusy(false);
      return;
    }
    const timer = window.setTimeout(() => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setBusy(true);
      setHint(null);
      searchPlaces(trimmed, biasLat != null && biasLon != null ? { lat: biasLat, lon: biasLon } : null, ctrl.signal)
        .then((found) => {
          if (ctrl.signal.aborted) return;
          setItems(found);
          setActive(0);
          setOpen(true);
          setHint(found.length === 0 ? "No matches. You can still plan with this text." : null);
        })
        .catch((error: unknown) => {
          if (isAbort(error)) return;
          setItems([]);
          setOpen(true);
          setHint("Search is unavailable. You can still try planning.");
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setBusy(false);
        });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [text, place, biasLat, biasLon]);

  function placeMenu() {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect) return;
    const below = window.innerHeight - rect.bottom;
    const top = below < 190 ? Math.max(8, rect.top - 250) : rect.bottom + 4;
    setMenuBox({ top, left: rect.left, width: rect.width });
  }

  useEffect(() => {
    if (!open) return;
    placeMenu();
    window.addEventListener("resize", placeMenu);
    window.addEventListener("scroll", placeMenu, true);
    return () => {
      window.removeEventListener("resize", placeMenu);
      window.removeEventListener("scroll", placeMenu, true);
    };
  }, [open, items, text]);

  function choose(next: Place) {
    onPlace(next);
    onText(next.label);
    setOpen(false);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (!open || items.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => Math.min(items.length - 1, index + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(0, index - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(items[active] ?? items[0]);
    }
  }

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="field-box" ref={boxRef}>
        <input
          id={id}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && items[active] ? `${listId}-${active}` : undefined}
          value={text}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            const value = event.target.value;
            onText(value);
            if (place && place.label !== value) onPlace(null);
          }}
          onFocus={() => {
            if (items.length > 0) setOpen(true);
          }}
          onBlur={() => {
            window.setTimeout(() => setOpen(false), 140);
          }}
          onKeyDown={onKeyDown}
        />
        {open && (
          <ul
            className="suggest"
            id={listId}
            role="listbox"
            style={menuBox ? { position: "fixed", top: menuBox.top, left: menuBox.left, width: menuBox.width } : undefined}
          >
            {busy && items.length === 0 && (
              <li className="suggest-hint" role="presentation">
                Searching…
              </li>
            )}
            {items.map((item, index) => (
              <li key={item.id} role="presentation">
                <button
                  type="button"
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === active}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(item)}
                >
                  {item.label}
                  {item.detail && <small>{item.detail}</small>}
                </button>
              </li>
            ))}
            {hint && (
              <li className="suggest-hint" role="presentation">
                {hint}
              </li>
            )}
          </ul>
        )}
      </div>
    </div>
  );
}
