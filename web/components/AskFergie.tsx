"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { AMENITY_LABELS } from "@/lib/amenities";
import { API_URL } from "@/lib/api";
import { track } from "@/lib/consent";
import { printDay } from "@/lib/eventRange";
import { STATUS } from "@/lib/events";
import { dateTime } from "@/lib/format";
import { noticeTitle } from "@/lib/notices";

import { Icon } from "./Icon";
import { HOURS_LABEL, HoursIcon, type HoursGroup } from "./OpenBadge";

type BusinessCard = {
  type: "business"; id: string; name: string; url: string; what?: string | null; neighbourhood?: string | null;
  hours_group?: HoursGroup | null; today?: { ranges: string[][]; in_season: boolean } | null; note?: string | null;
  /** The owner's newest hours update, when it's newer than the listed hours (as on the business page). */
  hours_update?: string | null;
  phone?: string | null; website?: string | null; booking_url?: string | null; map?: string | null; last_updated?: string | null;
};
type EventCard = {
  type: "event"; id: string; title: string; url: string; day: string; starts: string; place?: string | null;
  is_free: boolean; event_status?: string | null; rsvp_url?: string | null;
};
type NoticeCard = { type: "notice"; id: string; url: string; kind: string; street?: string | null; neighbourhood?: string | null; state?: string | null; text?: string | null };
type Card = BusinessCard | EventCard | NoticeCard;
type Search = {
  kind: "business" | "event" | "notice"; queries: string[]; category?: string | null; open_now?: boolean; amenities?: string[];
  from?: string; to?: string | null; free?: boolean; found: number; link: string; note?: string | null;
};
type Reply = { kind: string; text: string; cards: Card[]; search: Search | null; gap: { label: string; people: number; url: string } | null };
type Message = { role: "person"; text: string } | { role: "assistant"; reply: Reply } | { role: "error"; text: string };

const KEY = "fergie.ask";
const EXAMPLES = ["Is anywhere open for coffee right now?", "What's on this weekend?", "Any road closures?", "Where can I get my bike fixed?"];
const SMALL = "(max-width: 639px)";

/** The conversation lives in this tab only. The server keeps nothing about it. */
function load(): Message[] {
  try { return JSON.parse(sessionStorage.getItem(KEY) ?? "[]") as Message[]; } catch { return []; }
}
function save(messages: Message[]) {
  try { sessionStorage.setItem(KEY, JSON.stringify(messages.slice(-20))); } catch { /* storage blocked: it lasts until the panel closes */ }
}

/** "07:00" as "7 AM", the same way the answers say it. */
function twelve(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const hour = h % 24;
  if (m === 0 && (hour === 0 || hour === 12)) return hour === 12 ? "noon" : "midnight";
  return `${hour % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${hour < 12 ? "AM" : "PM"}`;
}

/** The "Ask Fergie" button in the header, and its panel. */
export function AskFergie() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const path = usePathname();
  // On a phone the panel covers the page, so opening another page closes it. Wider, it stays beside the page.
  useEffect(() => { if (window.matchMedia(SMALL).matches) setOpen(false); }, [path]);
  return (
    <>
      <button ref={button} type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="ask-fergie"
        aria-label="Ask Fergie" className="btn btn-secondary whitespace-nowrap px-3">
        <Icon name="search" />Ask<span className="hidden sm:inline"> Fergie</span>
      </button>
      {open && <Panel onClose={() => { setOpen(false); button.current?.focus(); }} />}
    </>
  );
}

function Panel({ onClose }: { onClose: () => void }) {
  const [messages, setMessages] = useState<Message[]>(load);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const titleId = useId();
  const inputId = useId();

  useEffect(() => {
    save(messages);
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [messages, busy]);

  useEffect(() => {
    input.current?.focus();
    // A phone shows only the panel, so the page behind it shouldn't scroll.
    const before = document.body.style.overflow;
    if (window.matchMedia(SMALL).matches) document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); close.current(); } };
    document.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = before; document.removeEventListener("keydown", onKey); };
  }, []);

  async function ask(question: string) {
    const q = question.trim();
    if (q.length < 2 || busy) return;
    // The last few turns, so a follow-up such as "what about Sunday?" makes sense.
    const earlier = messages.flatMap((m) => m.role === "person" ? [{ role: "person", text: m.text }]
      : m.role === "assistant" ? [{ role: "assistant", text: m.reply.text }] : []).slice(-4);
    setMessages((ms) => [...ms, { role: "person", text: q }]);
    setText("");
    setBusy(true);
    const timer = window.setTimeout(() => setSlow(true), 8000);
    try {
      // A plain request: no sign-in and no visitor IDs, so the server can't tell who asked.
      const res = await fetch(`${API_URL}/api/v1/assistant`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: q, earlier }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof body.detail === "string" ? body.detail : "Ask Fergie isn't available right now.");
      setMessages((ms) => [...ms, { role: "assistant", reply: body as Reply }]);
    } catch (e) {
      const offline = !(e instanceof Error) || e instanceof TypeError;
      setMessages((ms) => [...ms, { role: "error", text: offline ? "That didn't reach Fergie's site. Check your connection and try again." : e.message }]);
    } finally {
      window.clearTimeout(timer);
      setBusy(false);
      setSlow(false);
      input.current?.focus();
    }
  }

  return createPortal(
    <div id="ask-fergie" role="dialog" aria-labelledby={titleId}
      className="ask-panel fixed inset-y-0 right-0 z-[55] flex w-full flex-col border-l border-line bg-canvas shadow-xl sm:w-[26rem] print:hidden">
      <div className="flex min-h-14 items-center justify-between gap-2 border-b border-line pl-4 pr-2">
        <h2 id={titleId} className="font-serif text-xl tracking-tight text-ink">Ask Fergie</h2>
        <div className="flex items-center gap-2">
          {messages.length > 0 && <button type="button" disabled={busy} onClick={() => setMessages([])} className="tap link text-sm">Start over</button>}
          <button type="button" onClick={onClose} aria-label="Close Ask Fergie" className="flex size-11 items-center justify-center rounded-md text-ink hover:bg-bone">
            <Icon name="close" size={22} />
          </button>
        </div>
      </div>

      <div ref={log} role="log" aria-live="polite" className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
        {messages.length === 0 && <Intro onPick={ask} />}
        {messages.map((m, i) => <Turn key={i} m={m} />)}
        {busy && <p role="status" className="meta">{slow ? "Still looking. The AI service is slow at the moment." : "Looking through Fergie's listings…"}</p>}
      </div>

      <form className="border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
        <label htmlFor={inputId} className="sr-only">Your question</label>
        <div className="flex gap-2">
          <input id={inputId} ref={input} value={text} onChange={(e) => setText(e.target.value)} maxLength={300} autoComplete="off"
            enterKeyHint="send" placeholder="Ask about businesses, events, notices" className="field" />
          <button disabled={busy || text.trim().length < 2} className="btn btn-primary">Ask</button>
        </div>
        <p className="meta mt-2">
          Your question goes to our AI provider, so leave out personal details. Nothing is saved here.{" "}
          <Link href="/privacy#assistant" className="link">More</Link> · In an emergency, call 911.
        </p>
      </form>
    </div>,
    document.body,
  );
}

function Intro({ onPick }: { onPick: (q: string) => void }) {
  return (
    <div className="space-y-4">
      <p>
        Ask about Fergie&apos;s businesses, events and town notices. I search this site&apos;s own listings and answer only
        from what they say, so check with a business before you make a trip.
      </p>
      <ul className="flex flex-wrap gap-2">
        {EXAMPLES.map((q) => <li key={q}><button type="button" onClick={() => onPick(q)} className="chip text-left">{q}</button></li>)}
      </ul>
      <p className="meta">I never rank businesses. Matches come in the same shuffled order as the directory, and nobody can pay to be first.</p>
      <p className="text-sm">Rather use your own AI app? <Link href="/ai" className="link">Ask your AI about Fergie</Link></p>
    </div>
  );
}

function Turn({ m }: { m: Message }) {
  if (m.role === "person") return <p className="ml-auto w-fit max-w-[85%] rounded-xl bg-bone px-3 py-2 text-ink">{m.text}</p>;
  if (m.role === "error") {
    return (
      <div className="space-y-2 rounded-xl border border-line bg-surface p-3 text-sm">
        <p>{m.text}</p>
        <p className="flex flex-wrap gap-x-4">
          <Link href="/directory" className="link">Directory</Link><Link href="/events" className="link">Events</Link><Link href="/notices" className="link">Notices</Link>
        </p>
      </div>
    );
  }
  const r = m.reply;
  const s = r.search;
  return (
    <div className="space-y-3">
      <p className="text-ink">{r.text}</p>
      {r.kind === "emergency" && <a href="tel:911" className="btn btn-primary"><Icon name="phone" />Call 911</a>}
      {r.cards.length > 0 && <ul className="space-y-2">{r.cards.map((c) => <li key={`${c.type}-${c.id}`}><CardView c={c} /></li>)}</ul>}
      {r.gap && (
        <p className="rounded-md bg-yellow-wash px-3 py-2 text-sm text-yellow-ink">
          No listing in Fergie offers this yet, and {r.gap.people} people have searched for it.{" "}
          <Link href={r.gap.url} className="link">See it on What Fergie needs</Link>
        </p>
      )}
      {s && r.cards.length > 0 && s.found > r.cards.length && (
        <Link href={s.link} className="link inline-block text-sm">
          See all {s.found} on the {s.kind === "business" ? "directory" : s.kind === "event" ? "events page" : "notices page"}
        </Link>
      )}
      {s && <HowFound s={s} shown={r.cards.length} />}
    </div>
  );
}

function CardView({ c }: { c: Card }) {
  if (c.type === "event") {
    const status = c.event_status ? STATUS[c.event_status] : undefined;
    return (
      <div className="space-y-1 rounded-xl border border-line bg-surface p-3">
        <Link href={c.url} className="link font-medium text-ink">{c.title}</Link>
        <p className="text-sm">{printDay(c.day)} · {twelve(c.starts.slice(11, 16))}{c.place ? ` · ${c.place}` : ""}</p>
        {(status || c.is_free || c.rsvp_url) && (
          <p className="flex flex-wrap items-center gap-1.5">
            {status && <span className={`tag ${c.event_status === "cancelled" ? "tag-red" : "tag-yellow"}`}>{status}</span>}
            {c.is_free && <span className="tag tag-green">Free</span>}
            {c.rsvp_url && <a href={c.rsvp_url} rel="noopener" className="link text-sm">RSVP on the organizer&apos;s site</a>}
          </p>
        )}
      </div>
    );
  }
  if (c.type === "notice") {
    return (
      <div className="space-y-1 rounded-xl border border-line bg-surface p-3">
        <Link href={c.url} className="link font-medium text-ink">{noticeTitle(c)}</Link>
        <p className="flex flex-wrap items-center gap-1.5">
          <span className={`tag ${c.state === "active" ? "tag-red" : "tag-blue"}`}>{c.state === "active" ? "In effect" : "Coming up"}</span>
          {c.neighbourhood && <span className="meta">{c.neighbourhood.replace(/-/g, " ")}</span>}
        </p>
        {c.text && <p className="text-sm">{c.text}</p>}
      </div>
    );
  }
  const group = c.hours_group ?? "unlisted";
  const today = c.today?.ranges?.length ? `Today ${c.today.ranges.map(([a, b]) => `${twelve(a)} to ${twelve(b)}`).join(", ")}`
    : group === "gone" || group === "unlisted" ? null : c.today?.in_season === false ? "Closed for the season" : "Closed today";
  // A click on a contact button counts for the business, as it does on its page. The question isn't sent.
  const contact = (action: string) => () => track("contact_click", { business_id: c.id, action });
  return (
    <div className="space-y-2 rounded-xl border border-line bg-surface p-3">
      <div>
        <Link href={c.url} className="link font-medium text-ink">{c.name}</Link>
        <p className="meta">{[c.what, c.neighbourhood?.replace(/-/g, " ")].filter(Boolean).join(" · ")}</p>
      </div>
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <span className={`hours-${group} kind-tag hours-tag`}><HoursIcon group={group} />{HOURS_LABEL[group]}</span>
        {today && <span>{today}</span>}
      </p>
      {c.hours_update && <p className="rounded-md bg-yellow-wash px-2.5 py-1.5 text-sm text-yellow-ink">Owner&apos;s update: {c.hours_update}</p>}
      {c.note && <p className="text-sm text-muted">Note: {c.note}</p>}
      {(c.phone || c.website || c.booking_url || c.map) && (
        <p className="flex flex-wrap gap-2">
          {c.phone && <a href={`tel:${c.phone}`} onClick={contact("call")} className="chip"><Icon name="phone" />Call {c.phone}</a>}
          {c.website && <a href={c.website} rel="noopener" onClick={contact("website")} className="chip"><Icon name="globe" />Website</a>}
          {c.booking_url && <a href={c.booking_url} rel="noopener" onClick={contact("booking")} className="chip"><Icon name="calendar" />Book</a>}
          {c.map && <a href={c.map} rel="noopener" onClick={contact("directions")} className="chip"><Icon name="pin" />Map</a>}
        </p>
      )}
      {c.last_updated && <p className="meta">Listing last updated {dateTime(c.last_updated)}</p>}
    </div>
  );
}

/** What the AI searched for, in words, and the same search on the site, so anyone can check it and carry on. */
function HowFound({ s, shown }: { s: Search; shown: number }) {
  const words = s.queries.length ? ` for ${s.queries.map((q) => `“${q}”`).join(" or ")}` : "";
  const filters = [s.category, s.open_now && "open now", ...(s.amenities ?? []).map((a) => (AMENITY_LABELS[a] ?? a).toLowerCase()), s.free && "free only"]
    .filter(Boolean);
  const where = s.kind === "business" ? "the directory"
    : s.kind === "event" ? `events ${s.to ? `from ${printDay(s.from!)} to ${printDay(s.to)}` : `from ${printDay(s.from!)} on`}`
    : "the notices in effect or coming up";
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted">How I found this</summary>
      <div className="mt-2 space-y-2 rounded-md bg-bone px-3 py-2">
        <p>
          I searched {where}{words}{filters.length ? ` (${filters.join(", ")})` : ""} and found {s.found} {s.found === 1 ? "match" : "matches"}
          {shown && s.found > shown ? `, and showed the ${shown} that fit your question` : ""}.
        </p>
        {s.note && <p>{s.note}</p>}
        <p>An AI model turned your question into that search, then wrote the answer from those listings alone. It can still get things wrong.</p>
        <Link href={s.link} className="link">Run this search yourself</Link>
      </div>
    </details>
  );
}
