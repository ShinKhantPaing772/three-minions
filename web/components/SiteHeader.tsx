"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { setSession } from "@/lib/api";

import { useSession } from "./useSession";

const NAV = [
  { href: "/directory", label: "Directory" },
  { href: "/events", label: "Events" },
  { href: "/board", label: "Board" },
  { href: "/notices", label: "Notices" },
  { href: "/insights", label: "What Fergie needs" },
];

export function SiteHeader() {
  const { session } = useSession();
  const router = useRouter();
  const path = usePathname();
  const item = (href: string, label: string) => {
    const here = path === href || path.startsWith(`${href}/`) || (href === "/directory" && path.startsWith("/businesses"));
    return (
      <Link key={href} href={href} aria-current={here ? "page" : undefined}
        className={`nav-link whitespace-nowrap py-2 text-sm transition-colors ${here ? "text-ink" : "text-muted hover:text-ink"}`}>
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
                <button className="link whitespace-nowrap" onClick={() => { setSession(null); router.push("/"); }}>Sign out</button>
              </>
            ) : (
              <Link href="/login" className="btn btn-secondary">Sign in</Link>
            )}
          </div>
        </div>
        {/* One row that scrolls sideways on narrow screens. */}
        <nav aria-label="Main" className="-mx-4 flex gap-6 overflow-x-auto px-4 sm:mx-0 sm:px-0 [scrollbar-width:none]">
          {NAV.map((n) => item(n.href, n.label))}
          {session?.user.is_admin && item("/admin/queue", "Review queue")}
          {!!session?.user.owned_businesses.length && item("/owner", "My business")}
          {session && !session.user.is_admin && item("/requests", "My requests")}
        </nav>
      </div>
    </header>
  );
}
