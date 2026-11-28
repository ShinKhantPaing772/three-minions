"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { api } from "@/lib/api";

import { useBusinessEdit } from "./BusinessEdit";
import { useSession } from "./useSession";

type Mode = null | "claim" | "flag";

export function BusinessActions({ id, name, claimStatus, closed }: { id: string; name: string; claimStatus: string; closed?: boolean }) {
  const { session } = useSession();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(null);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [removal, setRemoval] = useState(false);
  const [sentRequest, setSentRequest] = useState(false);
  const isOwner = !!session?.user.owned_businesses.includes(id);
  // The page's cards turn into boxes to edit in place; see BusinessEdit.
  const pageEdit = useBusinessEdit();

  async function send(path: string, init: RequestInit) {
    setMsg(null);
    setSentRequest(false);
    setBusy(true);
    try {
      const r = await api<{ message?: string; status?: string }>(path, init);
      setSentRequest(r.status === "pending" && !!session);
      setMsg(r.status === "live" ? "Saved. The page is updated." : r.message ?? "Sent.");
      setMode(null);
      router.refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "That didn't send. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmDetails() {
    if (!window.confirm("Confirm that your description, contact details, links and hours shown here are still correct? Visitors will see that you confirmed them today.")) return;
    setMsg(null);
    setBusy(true);
    try {
      const r = await api<{ confirmed: string[] }>(`/businesses/${id}/confirm`, { method: "POST" });
      setMsg(r.confirmed.length ? "Confirmed. The page now shows today's date for these details." : "You already confirmed these details today.");
      router.refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Couldn't confirm. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: name, url });
      else { await navigator.clipboard.writeText(url); setMsg("Link copied."); }
    } catch { /* cancelled */ }
  }

  return (
    <section className="space-y-4 border-t border-line pt-6">
      <div className="flex flex-wrap gap-2">
        <button onClick={share} className="chip">Share</button>
        {isOwner && pageEdit && !pageEdit.editing && <button onClick={() => { setMsg(null); setMode(null); pageEdit.start(); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="chip chip-on">Edit this page</button>}
        {isOwner && <button disabled={busy} onClick={confirmDetails} className="chip">Still correct</button>}
        {/* Anyone can pin up a business's details. For its owner it's the sign for their window. */}
        {!closed && <a href={`/businesses/${id}/sign`} className="chip">{isOwner ? "Print a window sign" : "Print a flyer"}</a>}
        {!isOwner && session && claimStatus !== "verified" && <button onClick={() => { setText(""); setMsg(null); setMode("claim"); }} className="chip">I own this business</button>}
        {!isOwner && !session && claimStatus !== "verified" && <Link href="/login" className="chip">Own this business? Sign in to claim it</Link>}
        <button onClick={() => { setRemoval(false); setText(""); setMsg(null); setMode("flag"); }} className="chip">Report a mistake</button>
      </div>

      {mode === "claim" && (
        <form className="drop card space-y-3" onSubmit={(e) => { e.preventDefault(); send(`/businesses/${id}/claim`, { method: "POST", body: JSON.stringify({ details: text }) }); }}>
          <label htmlFor="claim" className="label">How can an admin confirm you own {name}?</label>
          <textarea id="claim" required minLength={10} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} aria-describedby="claim-privacy" className="field" />
          <p id="claim-privacy" className="rounded-md bg-blue-wash px-3 py-2 text-sm text-ink">
            Don&apos;t include private phone numbers, email or home addresses. An admin checks ownership using the contact details already on this listing. This is a demo: anyone can use the demo admin login and read what you write here.
          </p>
          <button disabled={busy} className="btn btn-primary">{busy ? "Sending…" : "Send claim"}</button>
        </form>
      )}

      {mode === "flag" && (
        <form className="drop card space-y-3" onSubmit={(e) => { e.preventDefault(); send(`/businesses/${id}/flag`, { method: "POST", body: JSON.stringify({ details: text, removal }) }); }}>
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" className="mt-1 size-4 accent-ink" checked={removal} onChange={(e) => setRemoval(e.target.checked)} />
            <span>Ask for this listing to be taken down
              <span className="meta block">An admin checks first. If they agree, the page is marked permanently closed.</span></span>
          </label>
          <label htmlFor="flag" className="label">{removal ? "Why should it be taken down? (No account needed.)" : "What's wrong? (No account needed.)"}</label>
          <textarea id="flag" required minLength={5} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} className="field" />
          <button disabled={busy} className="btn btn-primary">{busy ? "Sending…" : removal ? "Send removal request" : "Send report"}</button>
        </form>
      )}

      {msg && <p role="status" className="rounded-md border border-line bg-bone px-3 py-2 text-sm">{msg}{sentRequest && <> <Link href="/requests" className="link">Follow it in My requests</Link></>}</p>}
    </section>
  );
}
