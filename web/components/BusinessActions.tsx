"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { AMENITY_LABELS, attributeChanges, keepOnePerFact, offered } from "@/lib/amenities";
import { api } from "@/lib/api";

import { FeaturePicker } from "./FeaturePicker";
import { HoursEditor, sameWeek, toWeek, type Week } from "./HoursEditor";
import { useSession } from "./useSession";

type Mode = null | "claim" | "flag" | "edit";
const EDIT_FIELDS: [string, string][] = [["description", "Description"], ["phone", "Phone"], ["website", "Website"], ["booking_url", "Booking link"], ["hours_note", "Hours note"]];

export function BusinessActions({ id, name, claimStatus, hours, attributes }: {
  id: string; name: string; claimStatus: string; hours?: Week | null; attributes?: Record<string, unknown> | null;
}) {
  const { session } = useSession();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(null);
  const [text, setText] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [removal, setRemoval] = useState(false);
  const [sentRequest, setSentRequest] = useState(false);
  // null until the owner chooses to change hours, so unknown hours are never saved as "closed all week".
  const [week, setWeek] = useState<Week | null>(null);
  // What's offered now, from the premises facts, and the owner's new choice.
  const offeredNow = offered(attributes);
  const [amenities, setAmenities] = useState<string[]>(offeredNow);
  const isOwner = !!session?.user.owned_businesses.includes(id);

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
        {isOwner && <button onClick={() => { setWeek(hours ? toWeek(hours) : null); setAmenities(offeredNow); setMsg(null); setMode("edit"); }} className="chip chip-on">Edit this page</button>}
        {isOwner && <button disabled={busy} onClick={confirmDetails} className="chip">Still correct</button>}
        {isOwner && <a href={`/businesses/${id}/sign`} className="chip">Print a window sign</a>}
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

      {mode === "edit" && (
        <form className="drop card space-y-3" onSubmit={(e) => {
          e.preventDefault();
          const changes: Record<string, unknown> = Object.fromEntries(Object.entries(fields).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim()]));
          if (week && (!hours || !sameWeek(week, hours))) changes.hours = week;
          Object.assign(changes, attributeChanges(offeredNow, amenities));
          if (!Object.keys(changes).length) { setMsg("Nothing to save yet. Change a field, your hours or what's offered first."); return; }
          send(`/businesses/${id}`, { method: "PATCH", body: JSON.stringify({ changes }) });
        }}>
          <p className="text-sm">Your edits go live right away. Leave a text field blank to keep it as it is.</p>
          {EDIT_FIELDS.map(([k, label]) => (
            <div key={k}>
              <label htmlFor={`f-${k}`} className="label">{label}</label>
              <input id={`f-${k}`} value={fields[k] ?? ""} onChange={(e) => setFields({ ...fields, [k]: e.target.value })} className="field" />
            </div>
          ))}
          <fieldset className="space-y-2">
            <legend className="label">Weekly opening hours</legend>
            {week ? (
              <>
                <p className="meta">Tick the days you open. If you close after midnight, enter that time, such as 01:00. Holiday and seasonal hours aren&apos;t changed here.</p>
                <HoursEditor week={week} onChange={setWeek} />
              </>
            ) : (
              <p className="text-sm">Hours aren&apos;t listed yet.{" "}
                <button type="button" className="link" onClick={() => setWeek(toWeek(null))}>Add opening hours</button></p>
            )}
          </fieldset>
          <div>
            <label htmlFor="f-amenities" className="label">What&apos;s offered</label>
            <FeaturePicker id="f-amenities" options={AMENITY_LABELS} value={amenities} onChange={(next) => setAmenities(keepOnePerFact(amenities, next))}
              hint={["Search, e.g. step-free, vegan, Wi-Fi", "Add another, e.g. seating or takeout"]} />
            <p className="meta mt-1">Search for access, food and comfort options and choose what&apos;s true. Anything you never choose stays &quot;not known&quot;. Taking one away tells visitors you don&apos;t offer it.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button disabled={busy} className="btn btn-primary">{busy ? "Saving…" : "Save changes"}</button>
            <button type="button" className="btn btn-secondary" onClick={() => { setMode(null); setMsg(null); }}>Cancel</button>
          </div>
        </form>
      )}
      {msg && <p role="status" className="rounded-md border border-line bg-bone px-3 py-2 text-sm">{msg}{sentRequest && <> <Link href="/requests" className="link">Follow it in My requests</Link></>}</p>}
    </section>
  );
}
