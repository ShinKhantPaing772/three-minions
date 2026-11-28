"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { api } from "@/lib/api";

import { useSession } from "./useSession";

type Mode = null | "claim" | "flag" | "edit";
const EDIT_FIELDS: [string, string][] = [["description", "Description"], ["phone", "Phone"], ["website", "Website"], ["booking_url", "Booking link"], ["hours_note", "Hours note"]];

export function BusinessActions({ id, name, claimStatus }: { id: string; name: string; claimStatus: string }) {
  const { session } = useSession();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(null);
  const [text, setText] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isOwner = !!session?.user.owned_businesses.includes(id);

  async function send(path: string, init: RequestInit) {
    setMsg(null);
    setBusy(true);
    try {
      const r = await api<{ message?: string; status?: string }>(path, init);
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
        {isOwner && <button onClick={() => setMode("edit")} className="chip chip-on">Edit this page</button>}
        {isOwner && <button disabled={busy} onClick={confirmDetails} className="chip">Still correct</button>}
        {isOwner && <a href={`/businesses/${id}/sign`} className="chip">Print a window sign</a>}
        {!isOwner && session && claimStatus !== "verified" && <button onClick={() => setMode("claim")} className="chip">I own this business</button>}
        {!isOwner && !session && claimStatus !== "verified" && <Link href="/login" className="chip">Own this business? Sign in to claim it</Link>}
        <button onClick={() => setMode("flag")} className="chip">Report a mistake</button>
      </div>

      {mode === "claim" && (
        <form className="drop card space-y-3" onSubmit={(e) => { e.preventDefault(); send(`/businesses/${id}/claim`, { method: "POST", body: JSON.stringify({ details: text }) }); }}>
          <label htmlFor="claim" className="label">How can an admin confirm you own {name}?</label>
          <textarea id="claim" required minLength={10} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} className="field" />
          <button disabled={busy} className="btn btn-primary">{busy ? "Sending…" : "Send claim"}</button>
        </form>
      )}

      {mode === "flag" && (
        <form className="drop card space-y-3" onSubmit={(e) => { e.preventDefault(); send(`/businesses/${id}/flag`, { method: "POST", body: JSON.stringify({ details: text }) }); }}>
          <label htmlFor="flag" className="label">What&apos;s wrong? (No account needed.)</label>
          <textarea id="flag" required minLength={5} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} className="field" />
          <button disabled={busy} className="btn btn-primary">{busy ? "Sending…" : "Send report"}</button>
        </form>
      )}

      {mode === "edit" && (
        <form className="drop card space-y-3" onSubmit={(e) => {
          e.preventDefault();
          const changes = Object.fromEntries(Object.entries(fields).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim()]));
          send(`/businesses/${id}`, { method: "PATCH", body: JSON.stringify({ changes }) });
        }}>
          <p className="text-sm">Your edits go live right away. Leave a field blank to keep it as it is.</p>
          {EDIT_FIELDS.map(([k, label]) => (
            <div key={k}>
              <label htmlFor={`f-${k}`} className="label">{label}</label>
              <input id={`f-${k}`} value={fields[k] ?? ""} onChange={(e) => setFields({ ...fields, [k]: e.target.value })} className="field" />
            </div>
          ))}
          <button disabled={busy} className="btn btn-primary">{busy ? "Sending…" : "Save changes"}</button>
        </form>
      )}
      {msg && <p role="status" className="rounded-md border border-line bg-bone px-3 py-2 text-sm">{msg}</p>}
    </section>
  );
}
