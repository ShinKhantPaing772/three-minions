"use client";

import { useState } from "react";

import { ShareIcon, type ShareIconName } from "@/components/ShareIcon";

const e = encodeURIComponent;
const NEW_TAB = { target: "_blank", rel: "noopener noreferrer" } as const;

/** One choice: an icon in a circle with its name underneath. A link when it has an address. */
function Tile({ icon, label, href, newTab, onClick, expanded }: {
  icon: ShareIconName; label: string; href?: string; newTab?: boolean; onClick?: () => void; expanded?: boolean;
}) {
  const look = "group flex w-[5.75rem] flex-col items-center gap-2 rounded-lg py-2 text-center text-xs leading-tight text-body";
  const inside = (
    <>
      <span className="share-dot"><ShareIcon name={icon} /></span>
      {label}
    </>
  );
  return href
    ? <a href={href} className={look} {...(newTab ? NEW_TAB : {})}>{inside}</a>
    : <button type="button" onClick={onClick} aria-expanded={expanded} className={look}>{inside}</button>;
}

/**
 * Ways to send an event to a friend. These are ordinary links that open the visitor's own
 * app or the other service: nothing is loaded from them, and they learn nothing unless chosen.
 */
export function ShareEvent({ path, summary }: { path: string; summary: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const message = url ? `${summary}\n${url}` : "";
  const letter = `I thought you might like this:\n\n${message}`;

  async function copy(text: string, done: string) {
    try { await navigator.clipboard.writeText(text); setMsg(done); }
    catch { setMsg("Couldn't copy. Select the address below and copy it."); }
  }

  return (
    <div className="w-full space-y-3">
      <button type="button" aria-expanded={!!url} className="btn btn-secondary"
        // The address is read from the page when opened, so it's right on any host.
        onClick={() => { setUrl(url ? null : `${window.location.origin}${path}`); setEmailOpen(false); setMsg(null); }}>
        <ShareIcon name="share" size={17} />Share with a friend
      </button>
      {url && (
        <div className="drop card space-y-3 !p-4">
          <div className="flex flex-wrap gap-x-1 gap-y-2">
            <Tile icon="link" label="Copy link" onClick={() => copy(url, "Link copied. Paste it to your friend.")} />
            <Tile icon="email" label="Email" expanded={emailOpen} onClick={() => { setEmailOpen(!emailOpen); setMsg(null); }} />
            <Tile icon="text" label="Text message" href={`sms:?&body=${e(message)}`} />
            <Tile icon="whatsapp" label="WhatsApp" href={`https://wa.me/?text=${e(message)}`} newTab />
            <Tile icon="facebook" label="Facebook" href={`https://www.facebook.com/sharer/sharer.php?u=${e(url)}`} newTab />
            {typeof navigator !== "undefined" && "share" in navigator && (
              <Tile icon="more" label="More apps" onClick={() => { navigator.share({ title: summary, text: summary, url }).catch(() => {}); }} />
            )}
          </div>

          {emailOpen && (
            // A "mailto:" link does nothing on a computer with no email app set up, so webmail is offered first.
            <div role="group" aria-label="Choose how to email" className="drop space-y-2 rounded-lg bg-bone p-3">
              <p className="text-sm font-medium text-ink">Which email do you use?</p>
              <div className="flex flex-wrap gap-x-1 gap-y-2">
                <Tile icon="gmail" label="Gmail" newTab href={`https://mail.google.com/mail/?view=cm&fs=1&su=${e(summary)}&body=${e(letter)}`} />
                <Tile icon="outlook" label="Outlook" newTab href={`https://outlook.live.com/mail/0/deeplink/compose?subject=${e(summary)}&body=${e(letter)}`} />
                <Tile icon="mailapp" label="Mail app" href={`mailto:?subject=${e(summary)}&body=${e(letter)}`} />
                <Tile icon="copy" label="Copy message" onClick={() => copy(`${summary}\n\n${letter}`, "Message copied. Paste it into any email.")} />
              </div>
              <p className="meta">Gmail and Outlook open in a new tab, where you may need to sign in. You choose who to send it to. If &quot;Mail app&quot; does nothing, your device has no email app set up.</p>
            </div>
          )}

          <input readOnly aria-label="Event link" className="field" value={url} onFocus={(ev) => ev.target.select()} />
          <p role="status" className="meta">{msg}</p>
          <p className="meta">&quot;Text message&quot; needs a phone, or a computer set up to send texts.</p>
        </div>
      )}
    </div>
  );
}
