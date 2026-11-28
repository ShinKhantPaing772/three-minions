"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { useOrganizers } from "@/components/EventTools";
import { ReasonStep } from "@/components/ReasonStep";
import { ReportReply } from "@/components/PostActions";
import { useSession } from "@/components/useSession";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";
import type { Comment } from "@/lib/events";
import type { Reason } from "@/lib/queue";

const NOTE = "Comments appear right away with your name. Don't share anyone's address or phone number but your own.";

/** A small writing box, used for new comments, replies and edits. */
function Writer({ id, label, initial = "", send, busy, onSend, onCancel }: {
  id: string; label: string; initial?: string; send: string; busy: boolean;
  onSend: (text: string) => Promise<boolean>; onCancel?: () => void;
}) {
  const [text, setText] = useState(initial);
  return (
    <form className="drop space-y-2" onSubmit={async (e) => {
      e.preventDefault();
      // The words stay in the box if sending fails.
      if (text.trim() && (await onSend(text))) setText("");
    }}>
      <label htmlFor={id} className="label">{label}</label>
      <textarea id={id} required maxLength={1000} rows={onCancel ? 2 : 3} autoFocus={!!onCancel} className="field" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} className="btn btn-primary">{busy ? "Sending…" : send}</button>
        {onCancel && <button type="button" className="btn btn-secondary" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

export function EventComments({ id, initial, organizer }: { id: string; initial: Comment[] | null; organizer?: { kind: string; id: string } | null }) {
  const { session, ready } = useSession();
  // People who run this event are told their comments will be labelled, before they post.
  const mineToRun = useOrganizers();
  const labelled = !session?.user.is_admin && !!mineToRun?.some((o) => o.kind === organizer?.kind && o.id === organizer?.id);
  const [comments, setComments] = useState(initial);
  const [open, setOpen] = useState<{ kind: "reply" | "edit"; id: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<{ id: string; options: Reason[] } | null>(null);
  // A ref locks at once; the disabled button only takes effect on the next render.
  const sending = useRef(false);
  const token = session?.token;
  const load = useCallback(() => api<Comment[]>(`/events/${id}/comments`).then(setComments)
    .catch((e) => setMsg(e instanceof Error ? e.message : "Couldn't load comments")), [id]);
  // Asked again once signed in, so your own comments and reactions are marked.
  useEffect(() => { if (ready) load(); }, [ready, token, load]);

  async function run(work: () => Promise<unknown>, failed: string): Promise<boolean> {
    if (sending.current) return false;
    sending.current = true;
    setBusy(true);
    setMsg(null);
    try { await work(); await load(); return true; }
    catch (err) { setMsg(err instanceof Error ? err.message : failed); return false; }
    finally { sending.current = false; setBusy(false); }
  }

  const post = (text: string, parent_id: string | null) => run(async () => {
    await api(`/events/${id}/comments`, { method: "POST", body: JSON.stringify({ text, parent_id }) });
    setOpen(null);
  }, "Couldn't post your comment");

  const reaction = (c: Comment, value: "helpful" | "not_helpful", label: string, count: number) => {
    const on = c.my_reaction === value;
    const why = !session ? "Sign in to react" : c.mine ? "You can't rate your own comment" : undefined;
    return (
      <button type="button" aria-pressed={on} disabled={!!why || busy} title={why} className={`chip !min-h-8 !px-2.5 ${on ? "chip-on" : ""}`}
        onClick={() => run(() => api(`/events/${id}/comments/${c.id}/reaction`, { method: "POST", body: JSON.stringify({ value: on ? null : value }) }), "Couldn't save your reaction")}>
        {label} <span key={count} className="pop inline-block tabular-nums">{count}</span>
      </button>
    );
  };

  // Your own comment just needs a yes. Someone else's needs a reason they'll be shown.
  async function remove(c: Comment) {
    if (c.mine) {
      if (window.confirm("Delete this comment?")) run(() => api(`/events/${id}/comments/${c.id}`, { method: "DELETE" }), "Couldn't delete it");
      return;
    }
    try { setRemoving({ id: c.id, options: await api<Reason[]>("/admin/removal-reasons") }); }
    catch (err) { setMsg(err instanceof Error ? err.message : "Couldn't load the reasons"); }
  }

  const one = (c: Comment, isReply: boolean) => {
    if (c.removed) return <p className="text-sm italic text-muted">This comment was removed.</p>;
    const editing = open?.kind === "edit" && open.id === c.id;
    return (
      <div className="space-y-2">
        <p className="meta"><span className="font-medium text-ink">{c.author}</span>{c.from_organizer && <span className="tag tag-blue ml-2">Organizer</span>} · {dateTime(c.created)}{c.edited ? <span title={`Edited ${dateTime(c.edited)}`}> · edited</span> : null}</p>
        {editing ? (
          <Writer id={`edit-${c.id}`} label="Edit your comment" initial={c.text ?? ""} send="Save" busy={busy} onCancel={() => setOpen(null)}
            onSend={(text) => run(async () => { await api(`/events/${id}/comments/${c.id}`, { method: "PATCH", body: JSON.stringify({ text }) }); setOpen(null); }, "Couldn't save your change")} />
        ) : <p className="whitespace-pre-line break-words text-sm">{c.text}</p>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
          <span role="group" aria-label={`Was this comment by ${c.author} helpful?`} className="flex gap-1.5">
            {reaction(c, "helpful", "Helpful", c.helpful)}
            {reaction(c, "not_helpful", "Not helpful", c.not_helpful)}
          </span>
          {session && <button type="button" className="link" onClick={() => setOpen({ kind: "reply", id: c.id })}>Reply<span className="sr-only"> to {c.author}</span></button>}
          {c.mine && !editing && <button type="button" className="link" onClick={() => setOpen({ kind: "edit", id: c.id })}>Edit</button>}
          {(c.mine || session?.user.is_admin) && (
            <button type="button" disabled={busy} className="link"
              onClick={() => remove(c)}>Delete</button>
          )}
          {!c.mine && !session?.user.is_admin && <span className="meta"><ReportReply replyId={c.id} /></span>}
        </div>
        {removing?.id === c.id && (
          <ReasonStep id={c.id} label="Remove comment" confirm="Its author is told why and can appeal once." options={removing.options}
            reader="The comment's author sees this reason." busy={busy} onBack={() => setRemoving(null)}
            onYes={(r) => run(async () => {
              await api(`/events/${id}/comments/${c.id}?${new URLSearchParams({ reason_code: r?.code ?? "", reason: r?.note ?? "" })}`, { method: "DELETE" });
              setRemoving(null);
            }, "Couldn't remove it")} />
        )}
        {open?.kind === "reply" && open.id === c.id && (
          // A reply to a reply joins the same conversation.
          <Writer id={`reply-${c.id}`} label={`Reply to ${c.author}${isReply ? " in this conversation" : ""}`} send="Post reply" busy={busy}
            onCancel={() => setOpen(null)} onSend={(text) => post(text, c.id)} />
        )}
      </div>
    );
  };

  const top = comments?.filter((c) => !c.parent_id) ?? [];
  const total = comments?.filter((c) => !c.removed).length ?? 0;

  return (
    <section aria-labelledby="comments-title" className="space-y-4 border-t border-line pt-8">
      <h2 id="comments-title" className="section-title">{comments ? `${total} ${total === 1 ? "comment" : "comments"}` : "Comments"}</h2>
      {session ? <Writer id="comment" label="Add a comment" send="Post comment" busy={busy && !open} onSend={(text) => post(text, null)} />
        : <p className="text-sm"><Link href="/login" className="link">Sign in</Link> to comment, reply or react.</p>}
      {session && <p className="meta">{NOTE}{labelled ? " Because you run this event, your comments are marked Organizer." : ""}</p>}
      {msg && <p role="alert" className="rounded-md bg-red-wash px-3 py-2 text-sm text-red-ink">{msg}</p>}
      {!comments ? <p className="text-sm text-muted">Comments didn&apos;t load. <button className="link" onClick={() => load()}>Try again</button></p>
        : !comments.length ? <p className="text-sm text-muted">No comments yet.</p> : (
          <ul className="divide-y divide-line">
            {top.map((c) => {
              const replies = comments.filter((r) => r.parent_id === c.id);
              return (
                <li key={c.id} className="space-y-3 py-4">
                  {one(c, false)}
                  {replies.length > 0 && (
                    <ul aria-label="Replies" className="ml-3 space-y-4 border-l border-edge pl-4 sm:ml-8">
                      {replies.map((r) => <li key={r.id}>{one(r, true)}</li>)}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
    </section>
  );
}
