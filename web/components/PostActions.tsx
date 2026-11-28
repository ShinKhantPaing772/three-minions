"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { api } from "@/lib/api";

import { useSession } from "./useSession";

const LABELS: Record<string, string> = { thanks: "Thanks", helpful: "Helpful", me_too: "Me too" };

export function PostActions({ id, title, counts }: { id: string; title: string; counts: Record<string, number> }) {
  const { session } = useSession();
  const router = useRouter();
  const [c, setC] = useState(counts);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title, url });
      else { await navigator.clipboard.writeText(url); setMsg("Link copied. It previews with the post's title."); }
    } catch { /* cancelled */ }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {Object.keys(LABELS).map((k) => (
          <button key={k} disabled={!session || busy} title={session ? "" : "Sign in to react"}
            onClick={async () => {
              setBusy(true);
              try { setC(await api(`/board/${id}/reactions/${k}`, { method: "POST" })); }
              catch (err) { setMsg(err instanceof Error ? err.message : "Couldn't save your reaction. Try again."); }
              finally { setBusy(false); }
            }}
            className="chip">
            {LABELS[k]} <span key={c[k] ?? 0} className="pop inline-block">{c[k] ?? 0}</span>
          </button>
        ))}
        <button onClick={share} className="chip sm:ml-auto">Share</button>
        <a href={`/board/${id}/flyer`} className="chip">Print a flyer</a>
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
    </div>
  );
}

export function ReportReply({ replyId }: { replyId: string }) {
  const { session } = useSession();
  const [state, setState] = useState<"idle" | "open" | "sending" | "sent">("idle");
  const [failed, setFailed] = useState(false);
  if (!session) return null;
  if (state === "sent") return <span>Reported. Thanks.</span>;
  if (state === "sending") return <span role="status">Sending report…</span>;
  if (state === "idle") return <button className="link" onClick={() => setState("open")}>Report</button>;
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
  return (
    <span className="space-x-2">
      <button className="link" onClick={() => send("personal_info")}>Shares someone&apos;s personal info</button>
      <button className="link" onClick={() => send("unkind")}>Unkind</button>
      <button className="link" onClick={() => send("spam")}>Spam</button>
      {failed && <span role="alert" className="text-red-ink">Report not sent. Try again.</span>}
    </span>
  );
}
