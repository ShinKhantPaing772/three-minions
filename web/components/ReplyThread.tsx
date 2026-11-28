"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";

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
};

const when = (s?: string | null) => s?.replace("T", " ") ?? "";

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
    <ul className="divide-y divide-line">
      {threads(replies).map(({ reply, answers }) => (
        <li key={reply.id} className="py-4">
          <ReplyItem postId={postId} reply={reply} mine={mine.has(reply.id)} signedIn={!!session} />
          {answers.length > 0 && (
            <ul className="mt-3 space-y-3 border-l border-edge pl-4 sm:ml-4">
              {answers.map((a) => (
                <li key={a.id}>
                  <ReplyItem postId={postId} reply={a} mine={mine.has(a.id)} signedIn={!!session} />
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

function ReplyItem({ postId, reply, mine, signedIn }: { postId: string; reply: BoardReply; mine: boolean; signedIn: boolean }) {
  if (reply.deleted) return <p className="meta py-1 italic">This reply was deleted by its author.</p>;
  return <LiveReply postId={postId} reply={reply} mine={mine} signedIn={signedIn} />;
}

function LiveReply({ postId, reply, mine, signedIn }: { postId: string; reply: BoardReply; mine: boolean; signedIn: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<"view" | "reply" | "edit" | "delete">("view");
  const [text, setText] = useState(reply.text ?? "");
  const [shown, setShown] = useState({ text: reply.text, edited: reply.edited });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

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
    <div className="text-sm">
      {mode === "edit" ? null : <p className="whitespace-pre-line">{shown.text}</p>}
      {mode !== "edit" && (
        <div className="meta mt-1">
          <p>{reply.author} · {when(reply.created)}{shown.edited ? <span title={`Edited ${when(shown.edited)}`}> · edited</span> : null}</p>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {signedIn && (
            <button type="button" className="link" onClick={() => open("reply")} aria-expanded={mode === "reply"}>Reply</button>
          )}
          {mine && <button type="button" className="link" onClick={() => open("edit")}>Edit</button>}
          {mine && <button type="button" className="link" onClick={() => { setErr(null); setMode("delete"); }}>Delete</button>}
          {!mine && <ReportReply replyId={reply.id} />}
          </p>
        </div>
      )}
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
  );
}
