"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { MyRemovals } from "@/components/MyRemovals";
import { PageHeader } from "@/components/PageHeader";
import { useSession } from "@/components/useSession";
import { api, getSession, setSession, type User } from "@/lib/api";
import { dateTime } from "@/lib/format";

type Req = { id: string; kind: string; status: string; submitted: string; decided?: string | null; details?: string | null;
  business?: { id: string; name: string } | null; proposed_name?: string | null; reason?: string | null; action?: string; event_id?: string; event_title?: string; suggested?: boolean; editable?: boolean; revised?: string | null };

const EVENT_KINDS: Record<string, string> = { create: "New event", edit: "Event edit", cancel: "Event cancellation",
  postpone: "Event postponement", remove: "Event removal", request: "Event request" };
const EVENT_DONE: Record<string, [string, string]> = { create: ["Published", "Not published"], edit: ["Changes applied", "Changes not applied"],
  cancel: ["Cancellation confirmed", "Turned down: event restored"], postpone: ["Postponement confirmed", "Turned down: event restored"],
  remove: ["Removal confirmed", "Turned down: event restored"], request: ["Published", "Turned down"] };

const KINDS: Record<string, string> = { shoutout: "Shoutout", new_business: "New business", claim: "Business claim", edit: "Suggested edit", correction_flag: "Reported mistake",
  removal_request: "Removal request", reported_reply: "Reported reply", event: "Event request", creator_work: "Creator work" };

function outcome(r: Req): [string, string] {
  if (r.status === "pending") return ["Waiting for review", "tag-yellow"];
  const event = r.action ? EVENT_DONE[r.action] : undefined;
  if (event) return r.status === "approved" ? [event[0], "tag-green"] : [event[1], "tag-red"];
  if (r.status === "rejected") return [r.kind === "correction_flag" ? "No change made" : "Turned down", "tag-red"];
  if (r.status === "kept") return ["Reply kept", "tag-plain"];
  if (r.status === "removed") return ["Reply removed", "tag-green"];
  if (r.status === "approved" && r.event_id && !r.action) {
    return [r.kind === "removal_request" ? "Event removed" : "Fixed", "tag-green"];
  }
  const approved: Record<string, string> = { shoutout: "Published", new_business: "Listed: you're its owner", claim: "Approved: you're verified", edit: "Applied", removal_request: "Marked closed",
    correction_flag: "Accepted", event: "Approved, not published", creator_work: "Approved, not published" };
  return [approved[r.kind] ?? "Approved", "tag-green"];
}

export default function MyRequests() {
  const { session, ready } = useSession();
  const [items, setItems] = useState<Req[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const token = session?.token;
  const load = useCallback(() => {
    setError(null);
    api<Req[]>("/requests/mine").then((rows) => {
      setItems(rows);
      // An approved claim or new business makes them an owner. Pick that up without signing in again.
      if (rows.some((r) => r.status === "approved" && (r.kind === "claim" || r.kind === "new_business"))) {
        api<User>("/auth/me").then((me) => {
          const now = getSession();
          if (now && me.owned_businesses.join() !== now.user.owned_businesses.join()) setSession({ ...now, user: { ...now.user, ...me } });
        }).catch(() => {});
      }
    }).catch((e) => setError(e instanceof Error ? e.message : "Couldn't load your requests"));
  }, []);
  useEffect(() => { setItems(null); if (token) load(); }, [token, load]);

  if (!ready) return null;
  if (!session) return <p className="empty mx-auto max-w-md text-center"><Link href="/login" className="link">Sign in</Link> to see your requests.</p>;
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <PageHeader title="My requests" action={<Link href="/board/mine" className="btn btn-secondary">My posts</Link>}>
        <p className="text-sm">Claims, reports and other things you&apos;ve asked an admin to check. Only you can see this list.</p>
      </PageHeader>
      <MyRemovals key={token} />
      {error ? <p role="alert" className="empty">{error} <button className="link" onClick={load}>Try again</button></p>
        : !items ? <p className="meta" role="status">Loading your requests…</p>
        : !items.length ? <p className="empty">You haven&apos;t sent any requests yet.</p>
        : (
          <ul className="space-y-3">
            {items.map((r) => {
              const [label, colour] = outcome(r);
              return (
                <li key={r.id} className="card space-y-2">
                  <div className="flex flex-wrap gap-2"><span className={`tag ${colour}`}>{label}</span><span className="tag tag-plain">{(r.suggested ? "Event suggestion" : r.action && EVENT_KINDS[r.action]) || KINDS[r.kind] || r.kind.replace(/_/g, " ")}</span></div>
                  {r.event_title && (
                    <h2 className="card-title">{(r.action ? r.status === "approved" && r.action !== "remove" : !(r.status === "approved" && r.kind === "removal_request"))
                      ? <Link href={`/events/${r.event_id}`} className="link">{r.event_title}</Link> : r.event_title}</h2>
                  )}
                  {!r.event_title && r.business && <h2 className="card-title"><Link href={`/businesses/${r.business.id}`} className="link">{r.business.name}</Link></h2>}
                  {!r.event_title && !r.business && r.proposed_name && <h2 className="card-title">{r.proposed_name}</h2>}
                  {r.details && <p className="whitespace-pre-line text-sm">{r.details}</p>}
                  {r.reason && <p className="rounded-md bg-bone px-3 py-2 text-sm"><span className="font-medium text-ink">Admin&apos;s reason: </span>{r.reason}</p>}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="meta">Sent {dateTime(r.submitted)}{r.revised ? ` · last changed ${dateTime(r.revised)}` : ""}{r.decided ? ` · decided ${dateTime(r.decided)}` : ""}</p>
                    {r.editable && <Link href={`/events/requests/${r.id}`} className="btn btn-secondary">Edit request</Link>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
    </div>
  );
}
