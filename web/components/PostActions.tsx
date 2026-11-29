"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { api } from "@/lib/api";

import { IconAction } from "./IconAction";
import { ShareButton } from "./ShareButton";
import { useSession } from "./useSession";

const LABELS: Record<string, string> = { thanks: "Thanks", helpful: "Helpful", me_too: "Me too" };

export function PostActions({ id, title, counts }: { id: string; title: string; counts: Record<string, number> }) {
  const { session } = useSession();
  const router = useRouter();
  const [c, setC] = useState(counts);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState<Set<string>>(new Set());
  // Nobody reacts to their own post: its totals show without buttons.
  const [own, setOwn] = useState(false);

  useEffect(() => {
    if (!session) { setMine(new Set()); setOwn(false); return; }
    api<{ kinds: string[]; own?: boolean }>(`/board/${id}/reactions/mine`).then((r) => { setMine(new Set(r.kinds)); setOwn(!!r.own); }).catch(() => {});
  }, [session, id]);

  async function toggle(k: string) {
    const on = mine.has(k);
    setBusy(true);
    try {
      setC(await api(`/board/${id}/reactions/${k}`, { method: on ? "DELETE" : "POST" }));
      setMine((m) => { const n = new Set(m); if (on) n.delete(k); else n.add(k); return n; });
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Couldn't save your reaction. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {own ? (
          <p className="text-sm text-muted">
            {Object.keys(LABELS).map((k) => `${LABELS[k]} ${c[k] ?? 0}`).join(" · ")}
            <span className="meta block">Reactions on your own post come from other people.</span>
          </p>
        ) : Object.keys(LABELS).map((k) => (
          <button key={k} type="button" disabled={!session || busy} aria-pressed={mine.has(k)}
            title={!session ? "Sign in to react" : mine.has(k) ? "Tap again to take it back" : ""}
            onClick={() => toggle(k)}
            className={`chip ${mine.has(k) ? "chip-on" : ""}`}>
            {LABELS[k]} <span key={c[k] ?? 0} className="pop inline-block">{c[k] ?? 0}</span>
          </button>
        ))}
        <a href={`/board/${id}/flyer`} className="chip sm:ml-auto">Print a flyer</a>
      </div>
      {session ? (
        <form className="flex gap-2" onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try { await api(`/board/${id}/replies`, { method: "POST", body: JSON.stringify({ text }) }); setText(""); router.refresh(); }
          catch (err) { setMsg(err instanceof Error ? err.message : "Couldn't post your reply. Try again."); }
          finally { setBusy(false); }
        }}>
          <label htmlFor="reply" className="sr-only">Reply</label>
          <input id="reply" required maxLength={1500} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a reply"
            className="field flex-1" />
          <button disabled={busy} className="btn btn-primary">{busy ? "Sending…" : "Reply"}</button>
        </form>
      ) : (
        <p className="text-sm"><Link href="/login" className="link">Sign in</Link> to reply.</p>
      )}
      {msg && <p role="status" className="text-sm">{msg}</p>}
      <ShareButton title={title} />
    </div>
  );
}

/** With `iconSlot`, the report is a flag icon, matching the actions beside it, and what follows
 *  is shown in that element, under the reply, so it doesn't push in above the words reported. */
export function ReportReply({ replyId, iconSlot }: { replyId: string; iconSlot?: HTMLElement | null }) {
  const { session } = useSession();
  const [state, setState] = useState<"idle" | "open" | "sending" | "sent">("idle");
  const [failed, setFailed] = useState(false);
  const asIcon = iconSlot !== undefined;
  if (!session) return null;
  const send = async (reason: string) => {
    setFailed(false);
    setState("sending");
    try {
      await api(`/board/replies/${replyId}/report`, { method: "POST", body: JSON.stringify({ reason }) });
      setState("sent");
    } catch {
      setFailed(true);
      setState("open");
    }
  };
  const choices = (
    <span className="space-x-2">
      <button className="link" onClick={() => send("personal_info")}>Shares someone&apos;s personal info</button>
      <button className="link" onClick={() => send("unkind")}>Unkind</button>
      <button className="link" onClick={() => send("spam")}>Spam</button>
      {failed && <span role="alert" className="text-red-ink">Report not sent. Try again.</span>}
    </span>
  );
  const step = state === "sent" ? <span role="status">Reported. Thanks.</span>
    : state === "sending" ? <span role="status">Sending report…</span>
    : state === "open" ? choices : null;
  if (!asIcon) return step ?? <button className="link" onClick={() => setState("open")}>Report</button>;
  return (
    <>
      {/* Pressing the flag again closes the choices. */}
      {state !== "sent" && <IconAction icon="report" label="Report" expanded={state !== "idle"}
        onClick={() => { if (state === "sending") return; setFailed(false); setState(state === "open" ? "idle" : "open"); }} />}
      {step && iconSlot && createPortal(<p className="mt-2">{step}</p>, iconSlot)}
    </>
  );
}
