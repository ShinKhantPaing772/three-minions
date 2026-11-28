"use client";

import { useId, useRef, useState } from "react";

import { Icon } from "./Icon";

/**
 * Choose what an event or business offers by typing to search a fixed list. Chosen options show as chips that
 * can be removed. Works with the keyboard: arrows move through matches, Enter picks one, Backspace
 * in an empty box removes the last chip.
 */
export function FeaturePicker({ id, options, value, onChange, hint = ["Search, e.g. food, step-free, family", "Add another, e.g. seating or parking"] }: {
  id: string; options: Record<string, string>; value: string[]; onChange: (next: string[]) => void;
  /** Sample searches for the empty box: before anything is chosen, then after. */
  hint?: [string, string];
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const words = query.trim().toLowerCase();
  const matches = Object.entries(options).filter(([key, name]) => !value.includes(key) && (!words || name.toLowerCase().includes(words)));
  const add = (key: string) => { onChange(Object.keys(options).filter((k) => k === key || value.includes(k))); setQuery(""); setActive(0); input.current?.focus(); };
  const remove = (key: string) => onChange(value.filter((k) => k !== key));
  const shown = open && matches.length > 0;

  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Chosen">
          {value.map((key) => (
            <li key={key}>
              <button type="button" className="chip chip-on" onClick={() => remove(key)} aria-label={`Remove ${options[key] ?? key}`}>
                {options[key] ?? key}<span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"><Icon name="search" size={15} /></span>
        <input ref={input} id={id} type="text" role="combobox" autoComplete="off" className="field !pl-9"
          placeholder={value.length ? hint[1] : hint[0]}
          aria-expanded={shown} aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={shown ? `${listId}-${matches[Math.min(active, matches.length - 1)][0]}` : undefined}
          value={query}
          onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, matches.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            else if (e.key === "Enter" && shown) { e.preventDefault(); add(matches[Math.min(active, matches.length - 1)][0]); }
            else if (e.key === "Escape") setOpen(false);
            else if (e.key === "Backspace" && !query && value.length) remove(value[value.length - 1]);
          }} />
        {shown && (
          <ul id={listId} role="listbox" aria-label="Options" className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-line bg-surface py-1 shadow-lg">
            {matches.map(([key, name], i) => (
              <li key={key} id={`${listId}-${key}`} role="option" aria-selected={i === active}
                className={`cursor-pointer px-3 py-2 text-sm ${i === active ? "bg-bone text-ink" : "text-ink"}`}
                onPointerDown={(e) => e.preventDefault()} onPointerEnter={() => setActive(i)} onClick={() => add(key)}>
                {name}
              </li>
            ))}
          </ul>
        )}
        {open && words && !matches.length && <p className="meta mt-1" role="status">No option matches &quot;{query.trim()}&quot;. The list is fixed, so every listing is described the same way.</p>}
      </div>
    </div>
  );
}
