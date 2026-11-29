"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { setSession } from "@/lib/api";
import { keptTickets } from "@/lib/tickets";

import { Icon } from "./Icon";
import { useSession } from "./useSession";

const NAV = [
  { href: "/directory", label: "Directory" },
  { href: "/events", label: "Events" },
  { href: "/day", label: "Plan a day" },
  { href: "/news", label: "News" },
  { href: "/groups", label: "Groups" },
  { href: "/artists", label: "Artists" },
  { href: "/board", label: "Board" },
  { href: "/notices", label: "Notices" },
  { href: "/insights", label: "What Fergie needs" },
];

const isHere = (path: string, href: string) =>
  path === href || path.startsWith(`${href}/`) || (href === "/directory" && path.startsWith("/businesses"));

export function SiteHeader() {
  const { session } = useSession();
  const router = useRouter();
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  // The handle under the row, as fractions of its track: how wide it is and where it starts. Null when everything fits.
  const [bar, setBar] = useState<{ size: number; at: number } | null>(null);
  const track = useRef<HTMLDivElement>(null);
  // "My tickets" shows to anyone signed in, and to a guest once this browser keeps one of their tickets.
  const [hasTickets, setHasTickets] = useState(false);
  useEffect(() => {
    const read = () => setHasTickets(keptTickets().length > 0);
    read();
    window.addEventListener("fergie-tickets", read);
    window.addEventListener("storage", read);
    return () => { window.removeEventListener("fergie-tickets", read); window.removeEventListener("storage", read); };
  }, []);

  const links = [
    ...NAV,
    ...(hasTickets || session ? [{ href: "/tickets", label: "My tickets" }] : []),
    ...(session?.user.is_admin ? [{ href: "/admin/queue", label: "Review queue" }] : []),
    ...(session?.user.owned_businesses.length ? [{ href: "/owner", label: "My business" }] : []),
    ...(session && !session.user.is_admin ? [{ href: "/requests", label: "My requests" }] : []),
  ];
  const signOut = () => { setSession(null); setMenuOpen(false); router.push("/"); };

  // On a narrow screen the row of links is wider than the screen. Mark which edges have more to scroll to.
  useEffect(() => {
    const el = nav.current;
    if (!el) return;
    const mark = () => {
      const more = [el.scrollLeft > 4 && "left", el.scrollLeft + el.clientWidth < el.scrollWidth - 4 && "right"].filter(Boolean).join(" ");
      if (more) el.dataset.more = more; else delete el.dataset.more;
      const overflow = el.scrollWidth - el.clientWidth;
      setBar(overflow > 4 ? { size: el.clientWidth / el.scrollWidth, at: el.scrollLeft / el.scrollWidth } : null);
    };
    // A mouse wheel moves the row sideways while the pointer is over it, so nobody has to find a sideways scroll.
    const wheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const before = el.scrollLeft;
      el.scrollLeft += e.deltaY;
      if (el.scrollLeft !== before) e.preventDefault(); // at either end, let the page scroll as usual
    };
    mark();
    el.addEventListener("scroll", mark, { passive: true });
    el.addEventListener("wheel", wheel, { passive: false });
    const watch = new ResizeObserver(mark);
    watch.observe(el);
    return () => { el.removeEventListener("scroll", mark); el.removeEventListener("wheel", wheel); watch.disconnect(); };
  }, [session]);

  /** Dragging the handle moves the row; clicking the track jumps there. */
  const dragFrom = (e: React.PointerEvent<HTMLDivElement>, jump: boolean) => {
    const el = nav.current, t = track.current;
    if (!el || !t || !bar) return;
    e.preventDefault();
    const box = t.getBoundingClientRect();
    const perPixel = el.scrollWidth / box.width;
    if (jump) el.scrollLeft = (e.clientX - box.left) * perPixel - el.clientWidth / 2;
    const startX = e.clientX, startLeft = el.scrollLeft;
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => { el.scrollLeft = startLeft + (m.clientX - startX) * perPixel; };
    const up = () => { target.removeEventListener("pointermove", move); target.removeEventListener("pointerup", up); target.removeEventListener("pointercancel", up); };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
    target.addEventListener("pointercancel", up);
  };
  // The current page's item is scrolled into view, so the row shows where you are.
  useEffect(() => {
    const here = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (here && nav.current) {
      nav.current.scrollLeft = Math.max(0, here.offsetLeft - nav.current.clientWidth / 2 + here.offsetWidth / 2);
      // Update the edge fades now rather than waiting for the scroll event.
      nav.current.dispatchEvent(new Event("scroll"));
    }
  }, [path, session]);
  // Going to another page closes the side menu.
  useEffect(() => { setMenuOpen(false); }, [path]);

  return (
    <>
    {/* Above the pinned header, so it scrolls away and leaves more of a small screen for the page. */}
    {session?.user.is_demo && (
      <div className="bg-yellow-wash px-4 py-1 text-center text-xs text-yellow-ink print:hidden">
        You&apos;re using the demo {session.user.display_name.replace("Demo ", "").toLowerCase()} account.
      </div>
    )}
    <header className="sticky top-0 z-40 border-b border-line bg-canvas/90 backdrop-blur print:hidden">
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        <div className="flex min-h-14 items-center justify-between gap-4">
          <div className="flex items-center gap-1">
            {/* On a phone the links live in a side menu instead of a row that scrolls sideways. */}
            <button ref={menuButton} type="button" onClick={() => setMenuOpen(true)} aria-haspopup="dialog" aria-expanded={menuOpen}
              aria-label="Menu" className="-ml-2 flex size-11 items-center justify-center rounded-md text-ink hover:bg-bone md:hidden">
              <Icon name="menu" size={22} />
            </button>
            <Link href="/" className="font-serif text-2xl tracking-tight text-ink">Fergie</Link>
          </div>
          <div className="flex min-w-0 items-center gap-4 text-sm">
            {session ? (
              <>
                <span className="hidden truncate text-muted sm:inline">{session.user.display_name}</span>
                <button className="tap link whitespace-nowrap" onClick={signOut}>Sign out</button>
              </>
            ) : (
              <Link href="/login" className="btn btn-secondary">Sign in</Link>
            )}
          </div>
        </div>
        {/* From tablet width up: one row, which scrolls sideways if there are more links than room. */}
        <nav ref={nav} aria-label="Main" className="nav-scroll hidden gap-6 overflow-x-auto md:flex [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {links.map((n) => (
            <Link key={n.href} href={n.href} aria-current={isHere(path, n.href) ? "page" : undefined}
              className={`nav-link flex min-h-11 items-center whitespace-nowrap text-sm transition-colors ${isHere(path, n.href) ? "text-ink" : "text-muted hover:text-ink"}`}>
              {n.label}
            </Link>
          ))}
        </nav>
        {/* When the links don't all fit: a slim bar to drag the row along. Mouse only; the keyboard
            reaches every link with Tab, and each one scrolls into view. */}
        {bar && (
          <div ref={track} aria-hidden="true" onPointerDown={(e) => dragFrom(e, true)}
            className="group/bar relative mb-1 hidden h-2 cursor-pointer touch-none select-none md:block">
            <div className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-line" />
            <div onPointerDown={(e) => { e.stopPropagation(); dragFrom(e, false); }}
              className="absolute top-1/2 h-[3px] -translate-y-1/2 cursor-grab rounded-full bg-edge transition-colors hover:bg-muted active:cursor-grabbing active:bg-ink group-hover/bar:h-1"
              style={{ left: `${bar.at * 100}%`, width: `${bar.size * 100}%` }} />
          </div>
        )}
      </div>
      {menuOpen && <SideMenu links={links} path={path} signedInAs={session?.user.display_name ?? null} onSignOut={signOut}
        onClose={() => { setMenuOpen(false); menuButton.current?.focus(); }} />}
    </header>
    </>
  );
}

/**
 * The phone menu: a panel from the left over the page. It's drawn on <body> because the header's blur would
 * otherwise trap it inside the header. Escape, the close button or a tap outside closes it; the keyboard
 * stays inside while it's open, and the page behind doesn't scroll.
 */
function SideMenu({ links, path, signedInAs, onSignOut, onClose }: {
  links: { href: string; label: string }[]; path: string; signedInAs: string | null; onSignOut: () => void; onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    (panel.current?.querySelector<HTMLElement>('[aria-current="page"]') ?? panel.current?.querySelector<HTMLElement>("a, button"))?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); close.current(); return; }
      if (e.key !== "Tab" || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>("a, button")];
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = before; document.removeEventListener("keydown", onKey); };
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-50 md:hidden print:hidden">
      <div aria-hidden="true" className="side-menu-fade absolute inset-0 bg-ink/40" onClick={onClose} />
      <div ref={panel} role="dialog" aria-modal="true" aria-label="Menu"
        className="side-menu absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col overflow-y-auto border-r border-line bg-canvas shadow-xl">
        <div className="flex min-h-14 items-center justify-between border-b border-line px-4">
          <Link href="/" className="font-serif text-2xl tracking-tight text-ink">Fergie</Link>
          <button type="button" onClick={onClose} aria-label="Close menu" className="-mr-2 flex size-11 items-center justify-center rounded-md text-ink hover:bg-bone">
            <Icon name="close" size={22} />
          </button>
        </div>
        <nav aria-label="Main" className="flex-1 py-2">
          <ul>
            {links.map((n) => {
              const here = isHere(path, n.href);
              return (
                <li key={n.href}>
                  <Link href={n.href} aria-current={here ? "page" : undefined}
                    className={`flex min-h-12 items-center border-l-2 px-4 text-base ${here ? "border-ink bg-bone font-medium text-ink" : "border-transparent text-muted hover:bg-bone hover:text-ink"}`}>
                    {n.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="border-t border-line p-4 text-sm">
          {signedInAs ? (
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0 truncate text-muted">{signedInAs}</span>
              <button type="button" className="link whitespace-nowrap" onClick={onSignOut}>Sign out</button>
            </div>
          ) : <Link href="/login" className="btn btn-primary w-full justify-center">Sign in</Link>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
