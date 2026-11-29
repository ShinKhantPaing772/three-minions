"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useOrganizers } from "@/components/EventTools";
import { useSession } from "@/components/useSession";
import { api } from "@/lib/api";

type Action = "cancel" | "postpone" | "remove";
const ACTIONS: Record<Action, { button: string; title: string; explain: string; send: string }> = {
  cancel: { button: "Cancel event", title: "Cancel this event", send: "Cancel the event",
    explain: "The page stays up, clearly marked Cancelled, and sign-up buttons are removed. Use this so people don't turn up." },
  postpone: { button: "Postpone", title: "Postpone this event", send: "Postpone the event",
    explain: "The page stays up, clearly marked Postponed, and sign-up buttons are removed." },
  remove: { button: "Remove", title: "Remove this listing", send: "Hide the event",
    explain: "For duplicates and mistakes. The event is hidden right away. If it isn't going ahead, cancel it instead, so people can find that out." },
};

export function EventManage({ id, organizer, status, repeats, registration = false }: {
  id: string; organizer?: { kind: string; id: string } | null; status: string; repeats: boolean; registration?: boolean;
}) {
  const { session } = useSession();
  const router = useRouter();
  const mine = useOrganizers();
  const [action, setAction] = useState<Action | null>(null);
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const admin = !!session?.user.is_admin;
  if (!session || !(admin || mine?.some((o) => o.kind === organizer?.kind && o.id === organizer?.id))) return null;
  const open = (a: Action) => { setAction(a); setReason(""); setMsg(null); };
  const offered = (Object.keys(ACTIONS) as Action[]).filter((a) => !(a === "cancel" && status === "cancelled") && !(a === "postpone" && status === "postponed"));

  return (
    <section aria-label="Manage this event" className="space-y-3 border-t border-line pt-6">
      <h2 className="text-sm font-medium text-ink">Manage this event</h2>
      <div className="flex flex-wrap gap-2">
        <Link href={`/events/${id}/edit`} className="chip chip-on">Edit event</Link>
        {registration && <Link href={`/events/${id}/door`} className="chip chip-on">Door check-in</Link>}
        {offered.map((a) => <button key={a} type="button" className="chip" onClick={() => open(a)}>{ACTIONS[a].button}</button>)}
      </div>
      {action && (
        <form className="drop card space-y-3" onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setMsg(null);
          try {
            const r = await api<{ message: string }>(`/events/${id}/actions`, { method: "POST", body: JSON.stringify({ action, reason: reason.trim() }) });
            setMsg(r.message);
            setAction(null);
            router.refresh();
          } catch (err) {
            setMsg(err instanceof Error ? err.message : "That didn't work. Try again.");
          } finally {
            setBusy(false);
          }
        }}>
          <h3 className="card-title">{ACTIONS[action].title}</h3>
          <p className="text-sm">{ACTIONS[action].explain} {admin ? "" : "It happens now, and an admin checks it afterwards."}</p>
          {repeats && <p className="text-sm font-medium text-ink">This affects the whole repeating listing, not just one date.</p>}
          <label htmlFor="ev-reason" className="label">Why? (Only admins see this.)</label>
          <textarea id="ev-reason" required minLength={5} maxLength={500} className="field" value={reason} onChange={(e) => setReason(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <button disabled={busy} className="btn btn-primary">{busy ? "Sending…" : ACTIONS[action].send}</button>
            <button type="button" className="btn btn-secondary" onClick={() => setAction(null)}>Keep it as it is</button>
          </div>
        </form>
      )}
      {msg && <p role="status" className="rounded-md border border-line bg-bone px-3 py-2 text-sm">{msg}</p>}
    </section>
  );
}
