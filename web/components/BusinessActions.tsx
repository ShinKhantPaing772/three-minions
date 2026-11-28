"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { api } from "@/lib/api";

import { useSession } from "./useSession";

type Mode = null | "claim" | "flag" | "edit";
const EDIT_FIELDS: [string, string][] = [["description", "Description"], ["phone", "Phone"], ["website", "Website"], ["booking_url", "Booking link"], ["hours_note", "Hours note"]];
const input = "w-full rounded-md border border-black/15 dark:border-white/20 bg-transparent px-3 py-2 text-sm";

export function BusinessActions({ id, name, claimStatus }: { id: string; name: string; claimStatus: string }) {
  const { session } = useSession();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(null);
  const [text, setText] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const isOwner = !!session?.user.owned_businesses.includes(id);

  async function send(path: string, init: RequestInit) {
    setMsg(null);
    try {
      const r = await api<{ message?: string; status?: string }>(path, init);
      setMsg(r.status === "live" ? "Saved. The page is updated." : r.message ?? "Sent.");
      setMode(null);
      router.refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Something went wrong");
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
    <section className="space-y-3 border-t pt-4">
      <div className="flex flex-wrap gap-3 text-sm">
        <button onClick={share} className="underline">Share</button>
        {isOwner && <button onClick={() => setMode("edit")} className="underline font-medium">Edit this page</button>}
        {isOwner && <a href={`/businesses/${id}/sign`} className="underline">Print a window sign</a>}
        {!isOwner && session && claimStatus !== "verified" && <button onClick={() => setMode("claim")} className="underline">I own this business</button>}
        {!isOwner && !session && claimStatus !== "verified" && <Link href="/login" className="underline">Own this business? Sign in to claim it</Link>}
        <button onClick={() => setMode("flag")} className="underline">Report a mistake</button>
      </div>

      {mode === "claim" && (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); send(`/businesses/${id}/claim`, { method: "POST", body: JSON.stringify({ details: text }) }); }}>
          <label htmlFor="claim" className="text-sm">How can an admin confirm you own {name}?</label>
          <textarea id="claim" required minLength={10} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} className={input} />
          <button className="rounded-md bg-foreground text-background px-4 py-2 text-sm">Send claim</button>
        </form>
      )}

      {mode === "flag" && (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); send(`/businesses/${id}/flag`, { method: "POST", body: JSON.stringify({ details: text }) }); }}>
          <label htmlFor="flag" className="text-sm">What&apos;s wrong? (No account needed.)</label>
          <textarea id="flag" required minLength={5} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} className={input} />
          <button className="rounded-md bg-foreground text-background px-4 py-2 text-sm">Send report</button>
        </form>
      )}

      {mode === "edit" && (
        <form className="space-y-2" onSubmit={(e) => {
          e.preventDefault();
          const changes = Object.fromEntries(Object.entries(fields).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim()]));
          send(`/businesses/${id}`, { method: "PATCH", body: JSON.stringify({ changes }) });
        }}>
          <p className="text-sm">Your edits go live right away. Leave a field blank to keep it as it is.</p>
          {EDIT_FIELDS.map(([k, label]) => (
            <div key={k}>
              <label htmlFor={`f-${k}`} className="text-sm">{label}</label>
              <input id={`f-${k}`} value={fields[k] ?? ""} onChange={(e) => setFields({ ...fields, [k]: e.target.value })} className={input} />
            </div>
          ))}
          <button className="rounded-md bg-foreground text-background px-4 py-2 text-sm">Save changes</button>
        </form>
      )}
      {msg && <p role="status" className="text-sm">{msg}</p>}
    </section>
  );
}
