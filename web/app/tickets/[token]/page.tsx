"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import QRCode from "qrcode";
import { useCallback, useEffect, useState } from "react";

import { BackLink } from "@/components/BackLink";
import { Icon } from "@/components/Icon";
import { TicketQr } from "@/components/TicketQr";
import { api, API_URL } from "@/lib/api";
import { longWhen, sameDay, timeOnly, when } from "@/lib/events";
import { calendarFile, forgetTicket, keepTicket, keptTickets, people, prices, type Ticket } from "@/lib/tickets";

const ended = (t: Ticket) => !!t.event && Date.parse(t.event.ends || t.event.starts) < Date.now();

function whenText(e: NonNullable<Ticket["event"]>) {
  if (!e.ends) return longWhen(e.starts);
  return sameDay(e.starts, e.ends) ? `${longWhen(e.starts)} to ${timeOnly(e.ends)}` : `${longWhen(e.starts)} to ${longWhen(e.ends)}`;
}

/** Lines of text that fit a width, for drawing on a canvas. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, most: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > width && line) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines.length > most ? [...lines.slice(0, most - 1), `${lines.slice(most - 1).join(" ").slice(0, 40)}…`] : lines;
}

/** The ticket as a picture: the QR code, the code written out, and what it's for. */
async function ticketImage(t: Ticket): Promise<Blob> {
  const W = 720, H = 1200, pad = 56;
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#111111"; ctx.lineWidth = 4; ctx.strokeRect(12, 12, W - 24, H - 24);
  ctx.fillStyle = "#111111"; ctx.textAlign = "center";
  ctx.font = "600 22px system-ui, sans-serif";
  ctx.fillText("FERGIE EVENT TICKET", W / 2, 76);
  ctx.font = "bold 44px Georgia, serif";
  let y = 150;
  for (const line of wrap(ctx, t.event?.title ?? "Event", W - pad * 2, 3)) { ctx.fillText(line, W / 2, y); y += 54; }
  ctx.font = "26px system-ui, sans-serif";
  if (t.event) { ctx.fillText(when(t.event.starts), W / 2, y + 8); y += 40; }
  if (t.event?.place) { for (const line of wrap(ctx, t.event.place, W - pad * 2, 2)) { ctx.fillText(line, W / 2, y + 8); y += 36; } }
  const qr = new Image();
  qr.src = await QRCode.toDataURL(t.scan, { margin: 1, width: 520, errorCorrectionLevel: "M" });
  await qr.decode();
  const size = 520;
  ctx.drawImage(qr, (W - size) / 2, y + 30, size, size);
  y += 30 + size + 70;
  ctx.font = "bold 56px ui-monospace, Menlo, monospace";
  ctx.fillText(t.shown_code, W / 2, y);
  ctx.font = "28px system-ui, sans-serif";
  ctx.fillText(`${t.name} · ${people(t.party)}`, W / 2, y + 56);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No image"))), "image/png"));
}

/** On a phone, the share sheet (where Save Image lives); elsewhere, a download. */
async function hand(file: File) {
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try { await nav.share({ files: [file], title: file.name }); return; } catch (e) { if (e instanceof DOMException && e.name === "AbortError") return; }
  }
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

export default function TicketPage() {
  const { token } = useParams<{ token: string }>();
  const [t, setT] = useState<Ticket | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // Whether this browser keeps this ticket under My tickets. Only guests' tickets are ever kept.
  const [kept, setKept] = useState(false);

  const load = useCallback(() => {
    setError(null);
    api<Ticket>(`/tickets/${token}`).then((ticket) => {
      setT(ticket);
      // An account's ticket kept here before this rule belongs in the account, not this browser.
      if (ticket.account) forgetTicket(token);
      setKept(!ticket.account && keptTickets().some((k) => k.token === token));
    }).catch((e: Error) => {
      if (/No ticket/.test(e.message)) { setMissing(true); forgetTicket(token); } else setError(e.message);
    });
  }, [token]);
  useEffect(() => { load(); }, [load]);

  if (missing) return (
    <div className="empty mx-auto max-w-md space-y-3 text-center">
      <p role="alert">No ticket has this link. Check that you copied all of it.</p>
      <Link href="/tickets" className="link">My tickets</Link>
    </div>
  );
  if (error) return <p role="alert" className="empty mx-auto max-w-md">{error} <button className="link" onClick={load}>Try again</button></p>;
  if (!t) return <p className="meta text-center" role="status">Loading your ticket…</p>;

  const e = t.event;
  const over = ended(t);
  const active = t.status === "active";
  const usable = active && !!e && !e.unavailable && e.event_status !== "cancelled" && !over;
  const link = typeof window === "undefined" ? "" : window.location.href.split("#")[0];
  const owed = e ? prices(e) : null;

  async function cancel() {
    setBusy(true); setNote(null);
    try { setT(await api<Ticket>(`/tickets/${token}/cancel`, { method: "POST" })); setConfirming(false); }
    catch (err) { setNote(err instanceof Error ? err.message : "That didn't go through. Try again."); }
    finally { setBusy(false); }
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div className="print:hidden">{e && !e.unavailable ? <BackLink href={`/events/${e.id}`}>Back to the event</BackLink> : <BackLink href="/tickets">My tickets</BackLink>}</div>

      <article className="card space-y-5 !p-0 print:border-2 print:border-ink" aria-labelledby="ticket-title">
        <header className="space-y-2 border-b border-dashed border-line px-6 pb-5 pt-6">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted">Fergie event ticket</p>
          <h1 id="ticket-title" className="font-serif text-3xl leading-tight text-ink">{e?.title ?? "This event is no longer on Fergie"}</h1>
          {e && <p className="text-base text-ink">{whenText(e)}</p>}
          {e?.place && <p className="text-base text-ink">{e.place}</p>}
          {e?.organizer && <p className="meta">Organized by {e.organizer}</p>}
        </header>

        <div className="space-y-2 px-6">
          {!active && <p className="rounded-md bg-red-wash px-3 py-2 text-sm font-medium text-red-ink">This ticket is cancelled.</p>}
          {e?.unavailable && <p className="rounded-md bg-red-wash px-3 py-2 text-sm font-medium text-red-ink">This event is no longer listed on Fergie. Check with the organizer.</p>}
          {e?.event_status === "cancelled" && <p className="rounded-md bg-red-wash px-3 py-2 text-sm font-medium text-red-ink">The event is cancelled.</p>}
          {e?.event_status === "postponed" && <p className="rounded-md bg-yellow-wash px-3 py-2 text-sm font-medium text-yellow-ink">The event is postponed. Check with the organizer before you go.</p>}
          {e?.event_status === "rescheduled" && !over && <p className="rounded-md bg-yellow-wash px-3 py-2 text-sm font-medium text-yellow-ink">The event has a new date, shown above. Your ticket still works.</p>}
          {over && active && !t.checked_in && <p className="rounded-md bg-bone px-3 py-2 text-sm font-medium text-ink">This event has passed.</p>}
          {t.checked_in && <p className="rounded-md bg-green-wash px-3 py-2 text-sm font-medium text-green-ink">Checked in at {timeOnly(t.checked_in)}</p>}
        </div>

        <div className={`flex flex-col items-center gap-3 px-6 pb-6 ${active ? "" : "opacity-40"}`}>
          <TicketQr value={t.scan} label={`QR code for ticket ${t.shown_code}`} className="size-64 border-2 border-ink p-2 sm:size-72" />
          <p className="font-mono text-3xl font-bold tracking-[0.12em] text-ink" aria-label={`Ticket code ${t.shown_code.split("").join(" ")}`}>{t.shown_code}</p>
          <p className="text-base text-ink"><strong>{t.name}</strong> · {people(t.party)}</p>
          <p className="meta text-center">Show this at the door. No camera there? They can type the code.</p>
          {owed && active && <p className="rounded-md bg-bone px-3 py-2 text-center text-sm text-ink"><strong>Pay the organizer:</strong> {owed} This site doesn&apos;t take payment.</p>}
        </div>
      </article>

      {usable && (
        <section aria-labelledby="keep-it" className="space-y-4 print:hidden">
          <h2 id="keep-it" className="section-title">Keep it handy</h2>
          <div className="flex flex-wrap gap-2">
            {t.google_wallet && (
              <a href={`${API_URL}/api/v1/tickets/${token}/google-wallet`} className="btn btn-secondary"><Icon name="card" />Add to Google Wallet</a>
            )}
            <button type="button" className="btn btn-secondary" onClick={async () => {
              setNote(null);
              try { await hand(new File([await ticketImage(t)], `fergie-ticket-${t.shown_code}.png`, { type: "image/png" })); }
              catch { setNote("The image didn't save. Try a screenshot instead."); }
            }}>Save image</button>
            <button type="button" className="btn btn-secondary" onClick={() => hand(new File([calendarFile(t, link)], `${(e?.title ?? "event").replace(/[^\w]+/g, "-").toLowerCase()}.ics`, { type: "text/calendar" }))}>
              <Icon name="calendar" />Add to calendar
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => window.print()}>Print</button>
          </div>
          {t.google_wallet && (
            <p className="meta">Google Wallet works on Android phones. Until Google approves Fergie&apos;s Wallet account, only its test accounts can save the pass.</p>
          )}
          <details className="card space-y-3 text-sm">
            <summary className="cursor-pointer font-medium text-ink">Add to Apple Wallet</summary>
            <ol className="list-decimal space-y-1 pl-5">
              <li>Open this ticket on another screen, or print it. Your iPhone can&apos;t scan its own screen.</li>
              <li>On your iPhone, open Wallet, tap <strong>+</strong> and choose <strong>Create a Pass</strong>.</li>
              <li>Choose the <strong>Event</strong> pass, then scan the QR code above.</li>
              <li>Name it after the event and add the date.</li>
            </ol>
            <p className="meta">Create a Pass needs iOS 27. On older iPhones, save the image or keep this page. A pass in Wallet won&apos;t change if the event does, so check here before you go.</p>
          </details>
        </section>
      )}

      <section className="space-y-3 print:hidden">
        <p className="text-sm">
          <strong>Keep this page&apos;s link.</strong> It&apos;s how you get back to this ticket, and anyone who has it can open or cancel it.
          {t.account ? " It's also under My tickets whenever you sign in."
            : kept ? " This browser keeps it under My tickets until you forget it here. On a shared computer, do that before you leave."
            : ""}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-secondary" onClick={() => navigator.clipboard?.writeText(link).then(() => setNote("Link copied."), () => setNote("Copy the address from the address bar instead."))}>
            Copy ticket link
          </button>
          <Link href="/tickets" className="btn btn-secondary">My tickets</Link>
          {!t.account && e && (
            <button type="button" className="btn btn-secondary" onClick={() => {
              if (kept) { forgetTicket(token); setNote("This browser no longer keeps this ticket. Its link still opens it."); }
              else { keepTicket(token, e.id); setNote("This browser now keeps this ticket under My tickets."); }
              setKept(!kept);
            }}>{kept ? "Forget on this device" : "Keep on this device"}</button>
          )}
          {active && !t.checked_in && !over && !confirming && (
            <button type="button" className="link text-sm" onClick={() => setConfirming(true)}>Cancel my registration</button>
          )}
        </div>
        {confirming && (
          <div className="drop card space-y-3">
            <p className="text-sm">Cancel this ticket? Your {t.party === 1 ? "spot goes" : "spots go"} back to the organizer, and this QR code stops working.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} className="btn btn-primary" onClick={cancel}>{busy ? "Cancelling…" : "Yes, cancel it"}</button>
              <button type="button" className="btn btn-secondary" onClick={() => setConfirming(false)}>Keep my ticket</button>
            </div>
          </div>
        )}
        {note && <p role="status" className="rounded-md border border-line bg-bone px-3 py-2 text-sm">{note}</p>}
      </section>
    </div>
  );
}
