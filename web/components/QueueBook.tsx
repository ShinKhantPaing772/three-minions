"use client";

import { useCallback, useEffect, useState } from "react";

import { ArchiveCard } from "@/components/ArchiveCard";
import { Icon } from "@/components/Icon";
import { QueueCard } from "@/components/QueueCard";
import { api } from "@/lib/api";
import { askFor, outcomeFor, type Item, type Section } from "@/lib/queue";

type View = "todo" | "archive";
/** Lists longer than this get a search box, and show "3 of 40" without a button per page. */
const SHORT = 8;

/** The words someone might remember an item by. */
const words = (it: Item) => [askFor(it).question, askFor(it).tag, it.submitted_by_name, it.title, it.event_title, it.business_name,
  it.details, it.snapshot, it.decision_reason, it.decided_by, it.status === "pending" ? "" : outcomeFor(it).label]
  .filter(Boolean).join(" ").toLowerCase();

/**
 * One section of the review queue, one item to a page, in two books: still to review, and
 * already decided. The address remembers the page, so refreshing or a link from the
 * overview opens the same one.
 */
export function QueueBook({ section, pending, organizers, onDecided }: {
  section: Section; pending: Item[]; organizers: Record<string, string>; onDecided: (id: string) => void;
}) {
  const [view, setView] = useState<View>("todo");
  const [page, setPage] = useState({ todo: 0, archive: 0 });
  const [turned, setTurned] = useState<"next" | "back" | null>(null);
  const [archive, setArchive] = useState<Item[] | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [find, setFind] = useState("");
  const [ready, setReady] = useState(false);

  const loadArchive = useCallback(() => {
    setArchiveError(null);
    api<Item[]>(`/admin/queue?status=decided&kind=${section.kind}`).then(setArchive)
      .catch((e) => setArchiveError(e instanceof Error ? e.message : "Couldn't load the archive"));
  }, [section.kind]);
  useEffect(loadArchive, [loadArchive]);

  // Open at the page named in the address, once.
  useEffect(() => {
    if (ready) return;
    const hash = decodeURIComponent(window.location.hash.slice(1));
    if (hash === "archive") setView("archive");
    else {
      const at = pending.findIndex((i) => i.id === hash);
      if (at >= 0) setPage((p) => ({ ...p, todo: at }));
    }
    setReady(true);
  }, [ready, pending]);

  const all = view === "todo" ? pending : archive ?? [];
  const wanted = find.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const list = wanted.length ? all.filter((it) => { const said = words(it); return wanted.every((w) => said.includes(w)); }) : all;
  const at = Math.min(page[view], Math.max(0, list.length - 1));
  const current = list[at];

  useEffect(() => {
    if (!ready) return;
    const hash = view === "archive" ? "archive" : current?.id;
    window.history.replaceState(null, "", hash ? `#${hash}` : window.location.pathname);
  }, [ready, view, current?.id]);

  const turn = useCallback((to: number) => {
    if (to < 0 || to >= list.length || to === at) return;
    setTurned(to > at ? "next" : "back");
    setPage((p) => ({ ...p, [view]: to }));
    setDone(null);
  }, [at, list.length, view]);

  // The arrow keys turn pages too, except while typing or choosing in a box.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.target as HTMLElement).closest?.("input, textarea, select, [role=alertdialog]")) return;
      if (e.key === "ArrowRight") turn(at + 1);
      if (e.key === "ArrowLeft") turn(at - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [at, turn]);

  const open = (v: View) => { setView(v); setTurned(null); setDone(null); setFind(""); if (v === "archive") setPage((p) => ({ ...p, archive: 0 })); };

  const tab = (v: View, label: string, count: number | undefined) => (
    <button type="button" aria-pressed={view === v} onClick={() => open(v)}
      className={`border-b-2 px-1 py-1.5 text-sm font-medium transition-colors ${view === v ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"}`}>
      {label}{count === undefined ? "" : ` (${count})`}
    </button>
  );

  const step = (to: number, label: string, back: boolean) => (
    <button type="button" className="btn btn-secondary" disabled={to < 0 || to >= list.length} onClick={() => turn(to)}>
      {back && <span aria-hidden="true" className="rotate-180"><Icon name="arrow" size={14} /></span>}{label}
      {!back && <span aria-hidden="true"><Icon name="arrow" size={14} /></span>}
    </button>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-line pb-2">
        <div role="group" aria-label="Which items" className="flex gap-6">
          {tab("todo", "To review", pending.length)}
          {tab("archive", "Archive", archive?.length)}
        </div>
        {(all.length > SHORT || !!find) && (
          <input type="search" aria-label={view === "todo" ? "Find in what's waiting" : "Find in the archive"} placeholder="Find by name or words"
            value={find} onChange={(e) => { setFind(e.target.value); setPage((p) => ({ ...p, [view]: 0 })); setTurned(null); }}
            className="field !w-full sm:!w-56" />
        )}
        {list.length > 0 && (
          <nav aria-label="Pages" className="flex w-full flex-wrap items-center justify-between gap-2 lg:w-auto">
            {step(at - 1, "Previous", true)}
            <div className="order-last flex w-full flex-wrap items-center justify-center gap-1 sm:order-none sm:w-auto">
              <p aria-live="polite" className="mr-2 text-sm font-medium tabular-nums text-ink">{at + 1} of {list.length}</p>
              {list.length <= SHORT && list.map((it, i) => (
                <button key={it.id} type="button" onClick={() => turn(i)} aria-current={i === at ? "page" : undefined}
                  aria-label={`Page ${i + 1}${view === "todo" && it.urgent ? ", urgent" : ""}`}
                  className={`size-8 rounded-md border text-sm tabular-nums transition-colors ${i === at ? "border-ink bg-ink text-white" : view === "todo" && it.urgent ? "border-red-ink bg-red-wash text-red-ink" : "border-line bg-surface text-ink hover:border-edge"}`}>
                  {i + 1}
                </button>
              ))}
            </div>
            {step(at + 1, "Next", false)}
          </nav>
        )}
      </div>

      {done && (
        <p role="status" className="flex flex-wrap items-center gap-x-3 rounded-md bg-green-wash px-3 py-2 text-sm text-green-ink">
          {done} <button type="button" className="link" onClick={() => open("archive")}>See it in the archive</button>
        </p>
      )}

      {view === "archive" && archiveError ? <p role="alert" className="empty">{archiveError} <button className="link" onClick={loadArchive}>Retry</button></p>
        : view === "archive" && !archive ? <p className="meta" role="status">Loading the archive…</p>
        : !list.length && (
          <p className="empty">{find ? "Nothing matches those words." : view === "todo" ? "Nothing left to review. Past decisions are in the archive." : "Nothing has been decided here yet."}</p>
        )}

      {/* Every waiting page stays in place, so something half typed is still there when you turn back. */}
      {pending.map((it) => {
        const shown = view === "todo" && it.id === current?.id;
        return (
          <ul key={it.id} hidden={!shown} className={shown && turned ? `turn-${turned}` : undefined}>
            <QueueCard it={it} organizers={organizers} spread
              onDone={(id, msg) => { setTurned("next"); setDone(msg); onDecided(id); loadArchive(); }} />
          </ul>
        );
      })}
      {view === "archive" && current && <div key={current.id} className={turned ? `turn-${turned}` : undefined}><ArchiveCard it={current} organizers={organizers} /></div>}

      {list.length > 1 && <p className="text-sm text-muted">Turn pages with the buttons or your left and right arrow keys.</p>}
    </div>
  );
}
