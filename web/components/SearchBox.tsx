"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";

import { API_URL } from "@/lib/api";
import type { Business } from "@/lib/types";

/**
 * A search field that suggests businesses while you type. It only reads the directory:
 * nothing is counted as a search until the form is sent, so half-typed words never reach the town's insights.
 */
export function SearchBox({ defaultValue = "", placeholder }: { defaultValue?: string; placeholder: string }) {
  const router = useRouter();
  const listId = useId();
  const [text, setText] = useState(defaultValue);
  const [found, setFound] = useState<{ q: string; items: Business[] } | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  // One order for as long as this box is on the page, so the suggestions don't jump about while someone types.
  // It's only ever sent with a request, never shown, so the server and the browser needn't agree on it.
  const [seed] = useState(() => Math.floor(Math.random() * 1e9));
  const q = text.trim();

  useEffect(() => {
    if (!open || q.length < 2) return;
    const stop = new AbortController();
    const wait = setTimeout(async () => {
      try {
        // A plain fetch: no sign-in token and no tracking headers.
        // Shuffled, so that among equally good matches the five shown aren't always the first in the alphabet.
        const res = await fetch(`${API_URL}/api/v1/businesses?limit=5&order=shuffle&seed=${seed}&q=${encodeURIComponent(q)}`, { signal: stop.signal });
        if (res.ok) setFound({ q, items: (await res.json()).items });
      } catch { /* suggestions are extra; the Search button still works */ }
    }, 200);
    return () => { clearTimeout(wait); stop.abort(); };
  }, [q, open, seed]);

  const items = found?.q === q ? found.items : [];
  const show = open && q.length >= 2 && found?.q === q;

  return (
    <div className="relative min-w-0 flex-1">
      <label htmlFor="q" className="sr-only">Search Fergie</label>
      <input id="q" name="q" value={text} placeholder={placeholder} className="field" autoComplete="off"
        role="combobox" aria-expanded={show && items.length > 0} aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={show && active >= 0 ? `${listId}-${active}` : undefined}
        onChange={(e) => { setText(e.target.value); setOpen(true); setActive(-1); }}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") { setOpen(false); return; }
          if (!show || !items.length) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const step = e.key === "ArrowDown" ? 1 : -1;
            setActive((a) => (a < 0 ? (step > 0 ? 0 : items.length - 1) : (a + step + items.length) % items.length));
          } else if (e.key === "Enter" && items[active]) {
            e.preventDefault();
            router.push(`/businesses/${items[active].id}`);
          }
        }} />
      {show && (
        <div className="drop absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-lg border border-line bg-surface text-left shadow-[0_8px_24px_rgb(0_0_0/0.05)]">
          <ul id={listId} role="listbox" aria-label="Suggested businesses">
            {items.map((b, i) => (
              <li key={b.id} id={`${listId}-${i}`} role="option" aria-selected={i === active}
                // Keeps focus in the field so the list is still there when the click lands.
                onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setActive(i)}
                onClick={() => router.push(`/businesses/${b.id}`)}
                className={`cursor-pointer px-3 py-2 ${i === active ? "bg-bone" : ""}`}>
                <span className="block text-sm font-medium text-ink">{b.name}</span>
                <span className="meta block capitalize">{[b.subcategory, b.open_now ? "open now" : null].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
          <p role="status" className="meta border-t border-line px-3 py-2">
            {items.length ? "Press Enter to see all results." : "No quick match. Press Enter to search."}
          </p>
        </div>
      )}
    </div>
  );
}
