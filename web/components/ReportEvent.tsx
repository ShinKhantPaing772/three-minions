"use client";

import { useRef, useState } from "react";

import { api } from "@/lib/api";

/** Anyone can say an event's details are wrong, without an account. An admin decides what happens. */
export function ReportEvent({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [removal, setRemoval] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  return (
    <section aria-label="Report a problem with this listing" className="space-y-3">
      <button type="button" aria-expanded={open} className="link text-sm" onClick={() => { setOpen(!open); setMsg(null); setError(null); }}>
        Something wrong? Report a mistake
      </button>
      {open && (
        <form className="drop card space-y-3" onSubmit={async (e) => {
          e.preventDefault();
          if (sending.current) return;
          sending.current = true;
          setBusy(true);
          setError(null);
          try {
            const r = await api<{ message: string }>(`/events/${id}/report`, { method: "POST", body: JSON.stringify({ details: text, removal }) });
            setMsg(r.message);
            setText("");
            setRemoval(false);
            setOpen(false);
          } catch (err) {
            // The words stay in the box if sending fails.
            setError(err instanceof Error ? err.message : "That didn't send. Try again.");
          } finally {
            sending.current = false;
            setBusy(false);
          }
        }}>
          <label htmlFor="report-event" className="label">What&apos;s wrong, and what should it say?</label>
          <textarea id="report-event" required minLength={5} maxLength={1000} rows={3} className="field" value={text} onChange={(e) => setText(e.target.value)} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-ink" checked={removal} onChange={(e) => setRemoval(e.target.checked)} />
            Ask for this listing to be taken down
          </label>
          <p className="meta">No account needed. Only admins see your report. The listing stays as it is until an admin has checked it.</p>
          {error && <p role="alert" className="rounded-md bg-red-wash px-3 py-2 text-sm text-red-ink">{error}</p>}
          <button disabled={busy} className="btn btn-primary">{busy ? "Sending…" : "Send report"}</button>
        </form>
      )}
      {msg && <p role="status" className="rounded-md bg-green-wash px-3 py-2 text-sm text-green-ink">{msg}</p>}
    </section>
  );
}
