"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";

import { IconAction } from "./IconAction";
import { Reactions, ReactionsProvider } from "./Reactions";
import { ReportReply } from "./PostActions";
import { useSession } from "./useSession";

export type BoardReply = {
  id: string;
  author: string | null;
  text: string | null;
  created: string;
  edited?: string | null;
  parent_reply_id?: string | null;
  depth?: number;
  deleted?: boolean;
  /** Thanks and Helpful totals. */
  reactions?: Record<string, number> | null;
};

const WASHES = ["bg-blue-wash text-blue-ink", "bg-green-wash text-green-ink", "bg-yellow-wash text-yellow-ink"];

/** The author's first letter on a pale circle, the same colour for the same name, so a thread is easy to scan.
 *  The name is written beside it, so screen readers skip the circle. */
function Initial({ name, small }: { name: string; small: boolean }) {
  const wash = WASHES[[...name].reduce((n, ch) => n + ch.codePointAt(0)!, 0) % WASHES.length];
  return (
    <span aria-hidden="true" className={`flex shrink-0 items-center justify-center rounded-full font-semibold uppercase ${wash} ${small ? "size-7 text-xs sm:size-8 sm:text-sm" : "size-8 text-sm sm:size-10 sm:text-base"}`}>
      {[...name.trim()][0]}
    </span>
  );
}

/** Top-level replies in time order, each followed by its own answers. Orphans (parent hidden) show at top level. */
function threads(replies: BoardReply[]) {
  const ids = new Set(replies.map((r) => r.id));
  const kids = new Map<string, BoardReply[]>();
  const top: BoardReply[] = [];
  for (const r of replies) {
    if (r.parent_reply_id && ids.has(r.parent_reply_id)) {
      kids.set(r.parent_reply_id, [...(kids.get(r.parent_reply_id) ?? []), r]);
    } else top.push(r);
  }
  return top.map((r) => ({ reply: r, answers: kids.get(r.id) ?? [] }));
}

export function ReplyThread({ postId, replies }: { postId: string; replies: BoardReply[] }) {
  const { session } = useSession();
  const [mine, setMine] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!session) { setMine(new Set()); return; }
    api<{ reply_ids: string[] }>(`/board/${postId}/replies/mine`)
      .then((r) => setMine(new Set(r.reply_ids)))
      .catch(() => setMine(new Set()));
  }, [session, postId, replies]);

  if (replies.length === 0) {
    return <p className="py-4 text-sm text-muted">No replies yet. Seen something useful? Be the first to answer.</p>;
  }

  return (
    <ReactionsProvider targetKind="reply" ids={replies.filter((r) => !r.deleted).map((r) => r.id)}>
    <ul className="space-y-4 pt-2">
      {threads(replies).map(({ reply, answers }) => (
        // One card for each conversation: a reply and the answers to it.
        <li key={reply.id} className="card !p-4 sm:!p-5">
          <ReplyItem postId={postId} reply={reply} mine={mine.has(reply.id)} signedIn={!!session} />
          {answers.length > 0 && (
            <ul aria-label={reply.deleted ? "Answers" : `Answers to ${reply.author}`} className="mt-4 space-y-4 border-l-2 border-edge pl-3 sm:ml-5 sm:pl-5">
              {answers.map((a) => (
                <li key={a.id}>
                  <ReplyItem postId={postId} reply={a} mine={mine.has(a.id)} signedIn={!!session} answer />
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
    </ReactionsProvider>
  );
}

type ItemProps = { postId: string; reply: BoardReply; mine: boolean; signedIn: boolean; answer?: boolean };

function ReplyItem(props: ItemProps) {
  if (props.reply.deleted) return <p className="rounded-md bg-bone px-3 py-2 text-sm italic text-muted">This reply was deleted by its author.</p>;
  return <LiveReply {...props} />;
}

function LiveReply({ postId, reply, mine, signedIn, answer = false }: ItemProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"view" | "reply" | "edit" | "delete">("view");
  const [text, setText] = useState(reply.text ?? "");
  const [shown, setShown] = useState({ text: reply.text, edited: reply.edited });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [reportSlot, setReportSlot] = useState<HTMLDivElement | null>(null);

  useEffect(() => { setShown({ text: reply.text, edited: reply.edited }); }, [reply.text, reply.edited]);

  function open(next: "reply" | "edit") {
    setErr(null);
    setText(next === "edit" ? shown.text ?? "" : "");
    setMode(next);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      if (mode === "edit") {
        const r = await api<{ text: string; edited: string | null }>(`/board/replies/${reply.id}`, {
          method: "PATCH", body: JSON.stringify({ text }),
        });
        setShown({ text: r.text, edited: r.edited });
      } else {
        await api(`/board/${postId}/replies`, {
          method: "POST", body: JSON.stringify({ text, parent_reply_id: reply.id }),
        });
      }
      setMode("view");
      router.refresh();
    } catch (x) {
      setErr(x instanceof Error ? x.message : "That didn't go through. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setErr(null);
    try {
      await api(`/board/replies/${reply.id}`, { method: "DELETE" });
      router.refresh();
    } catch (x) {
      setErr(x instanceof Error ? x.message : "Couldn't delete it. Try again.");
      setBusy(false);
    }
  }

  const fieldId = `${mode}-${reply.id}`;
  return (
    <div className="flex gap-2 sm:gap-3">
      <Initial name={reply.author ?? "A neighbour"} small={answer} />
      <div className="min-w-0 flex-1 text-sm">
      {/* Who and when come first, with the actions at the top right. Where there isn't room
          beside the name, as on a phone, the actions drop to their own line. */}
      <div className="flex flex-wrap items-start gap-x-2">
        <p className="flex min-w-0 flex-1 basis-44 flex-wrap items-baseline gap-x-2">
          <span className="text-base font-semibold text-ink">{reply.author}</span>
          {mine && <span className="tag tag-blue">You</span>}
          <span className="text-sm text-muted">{dateTime(reply.created)}{shown.edited ? <span title={`Edited ${dateTime(shown.edited)}`}> · edited</span> : null}</span>
        </p>
        {mode !== "edit" && (
          <div className="-my-2 -mr-2 ml-auto flex flex-wrap items-center justify-end">
            {signedIn && <IconAction icon="reply" label="Reply" about={`to ${reply.author}`} onClick={() => open("reply")} expanded={mode === "reply"} />}
            {mine && <IconAction icon="edit" label="Edit" onClick={() => open("edit")} />}
            {mine && <IconAction icon="delete" label="Delete" onClick={() => { setErr(null); setMode("delete"); }} />}
            {!mine && <ReportReply replyId={reply.id} iconSlot={reportSlot} />}
          </div>
        )}
      </div>
      {mode !== "edit" && <p className="mt-1.5 whitespace-pre-line break-words text-[1.0625rem] leading-relaxed text-ink">{shown.text}</p>}
      {mode !== "edit" && <Reactions targetKind="reply" id={reply.id} counts={reply.reactions} own={mine} />}
      <div ref={setReportSlot} className="[&_button]:text-left" />
      {mode === "delete" && (
        <div role="group" aria-label="Confirm delete" className="mt-2 flex flex-wrap items-center gap-2">
          <p className="w-full">Delete this reply? This can&apos;t be undone.</p>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={remove}>{busy ? "Deleting…" : "Delete"}</button>
          <button type="button" className="btn btn-secondary" onClick={() => setMode("view")}>Keep it</button>
          {err && <p role="alert" className="text-sm">{err}</p>}
        </div>
      )}
      {(mode === "reply" || mode === "edit") && (
        <form onSubmit={submit} className="mt-2 space-y-2">
          <label htmlFor={fieldId} className={mode === "reply" ? "meta block" : "sr-only"}>
            {mode === "reply" ? `Replying to ${reply.author}` : "Edit your reply"}
          </label>
          <textarea id={fieldId} required maxLength={1500} rows={mode === "edit" ? 3 : 2} value={text} autoFocus
            onChange={(e) => setText(e.target.value)} className="field w-full"
            placeholder={mode === "reply" ? "Write a reply" : undefined} />
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn btn-primary" disabled={busy || !text.trim()}>
              {busy ? "Saving…" : mode === "edit" ? "Save" : "Reply"}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => { setMode("view"); setErr(null); }}>Cancel</button>
            {err && <p role="alert" className="text-sm">{err}</p>}
          </div>
        </form>
      )}
      </div>
    </div>
  );
}
