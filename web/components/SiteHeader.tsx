"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { setSession } from "@/lib/api";

import { useSession } from "./useSession";

const NAV = [
  { href: "/directory", label: "Directory" },
  { href: "/events", label: "Events" },
  { href: "/news", label: "News" },
  { href: "/groups", label: "Groups" },
  { href: "/creators", label: "Creators" },
  { href: "/board", label: "Board" },
  { href: "/notices", label: "Notices" },
  { href: "/insights", label: "What Fergie needs" },
];

export function SiteHeader() {
  const { session } = useSession();
  const router = useRouter();
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);

  // On a phone the menu is wider than the screen. Mark which edges have more to scroll to.
  useEffect(() => {
    const el = nav.current;
    if (!el) return;
    const mark = () => {
      const more = [el.scrollLeft > 4 && "left", el.scrollLeft + el.clientWidth < el.scrollWidth - 4 && "right"].filter(Boolean).join(" ");
      if (more) el.dataset.more = more; else delete el.dataset.more;
    };
    mark();
    el.addEventListener("scroll", mark, { passive: true });
    const watch = new ResizeObserver(mark);
    watch.observe(el);
    return () => { el.removeEventListener("scroll", mark); watch.disconnect(); };
  }, [session]);
  // The current page's item is scrolled into view, so a phone shows where you are.
  useEffect(() => {
    const here = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (here && nav.current) {
      nav.current.scrollLeft = Math.max(0, here.offsetLeft - nav.current.clientWidth / 2 + here.offsetWidth / 2);
      // Update the edge fades now rather than waiting for the scroll event.
      nav.current.dispatchEvent(new Event("scroll"));
    }
  }, [path, session]);
  const item = (href: string, label: string) => {
    const here = path === href || path.startsWith(`${href}/`) || (href === "/directory" && path.startsWith("/businesses"));
    return (
      <Link key={href} href={href} aria-current={here ? "page" : undefined}
        className={`nav-link flex min-h-11 items-center whitespace-nowrap text-sm transition-colors ${here ? "text-ink" : "text-muted hover:text-ink"}`}>
        {label}
      </Link>
    );
  };
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-canvas/90 backdrop-blur print:hidden">
      {session?.user.is_demo && (
        <div className="bg-yellow-wash px-4 py-1 text-center text-xs text-yellow-ink">
          You&apos;re using the demo {session.user.display_name.replace("Demo ", "").toLowerCase()} account.
        </div>
      )}
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        <div className="flex min-h-14 items-center justify-between gap-4">
          <Link href="/" className="font-serif text-2xl tracking-tight text-ink">Fergie</Link>
          <div className="flex min-w-0 items-center gap-4 text-sm">
            {session ? (
              <>
                <span className="hidden truncate text-muted sm:inline">{session.user.display_name}</span>
                <button className="tap link whitespace-nowrap" onClick={() => { setSession(null); router.push("/"); }}>Sign out</button>
              </>
            ) : (
              <Link href="/login" className="btn btn-secondary">Sign in</Link>
            )}
          </div>
        </div>
        {/* One row that scrolls sideways on narrow screens. */}
        <nav ref={nav} aria-label="Main" className="nav-scroll -mx-4 flex gap-6 overflow-x-auto px-4 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {NAV.map((n) => item(n.href, n.label))}
          {session?.user.is_admin && item("/admin/queue", "Review queue")}
          {!!session?.user.owned_businesses.length && item("/owner", "My business")}
          {session && !session.user.is_admin && item("/requests", "My requests")}
        </nav>
      </div>
    </header>
  );
}
