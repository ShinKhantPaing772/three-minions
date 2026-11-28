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

  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title, url });
      else { await navigator.clipboard.writeText(url); setMsg("Link copied. It previews with the post's title."); }
    } catch { /* cancelled */ }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {Object.keys(LABELS).map((k) => (
          <button key={k} disabled={!session} title={session ? "" : "Sign in to react"}
            onClick={async () => setC(await api(`/board/${id}/reactions/${k}`, { method: "POST" }))}
            className="rounded-full border px-3 py-1 disabled:opacity-50">
            {LABELS[k]} {c[k] ?? 0}
          </button>
        ))}
        <button onClick={share} className="underline ml-2">Share</button>
        <a href={`/board/${id}/flyer`} className="underline">Print a flyer</a>
      </div>
      {session ? (
        <form className="flex gap-2" onSubmit={async (e) => {
          e.preventDefault();
          try { await api(`/board/${id}/replies`, { method: "POST", body: JSON.stringify({ text }) }); setText(""); router.refresh(); }
          catch (err) { setMsg(err instanceof Error ? err.message : "Couldn't post your reply"); }
        }}>
          <label htmlFor="reply" className="sr-only">Reply</label>
          <input id="reply" required maxLength={1500} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a reply"
            className="flex-1 min-w-0 rounded-md border border-black/15 dark:border-white/20 bg-transparent px-3 py-2 text-sm" />
          <button className="rounded-md bg-foreground text-background px-4 text-sm">Reply</button>
        </form>
      ) : (
        <p className="text-sm"><Link href="/login" className="underline">Sign in</Link> to reply.</p>
      )}
      {msg && <p role="status" className="text-sm">{msg}</p>}
    </div>
  );
}

export function ReportReply({ replyId }: { replyId: string }) {
  const { session } = useSession();
  const [state, setState] = useState<"idle" | "open" | "sent">("idle");
  if (!session) return null;
  if (state === "sent") return <span>Reported. Thanks.</span>;
  if (state === "idle") return <button className="underline" onClick={() => setState("open")}>Report</button>;
  const send = async (reason: string) => {
    await api(`/board/replies/${replyId}/report`, { method: "POST", body: JSON.stringify({ reason }) });
    setState("sent");
  };
  return (
    <span className="space-x-2">
      <button className="underline" onClick={() => send("personal_info")}>Shares someone&apos;s personal info</button>
      <button className="underline" onClick={() => send("unkind")}>Unkind</button>
      <button className="underline" onClick={() => send("spam")}>Spam</button>
    </span>
  );
}
