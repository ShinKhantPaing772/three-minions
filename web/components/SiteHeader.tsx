"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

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
  return (
    <header className="border-b border-black/10 dark:border-white/10">
      {session?.user.is_demo && (
        <div className="bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100 text-xs px-4 py-1 text-center">
          You&apos;re using the demo {session.user.display_name.replace("Demo ", "").toLowerCase()} account.
        </div>
      )}
      <nav className="mx-auto max-w-5xl flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <Link href="/" className="font-semibold mr-2">Fergie</Link>
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} className="text-sm hover:underline">{n.label}</Link>
        ))}
        <span className="ml-auto flex items-center gap-3 text-sm">
          {session ? (
            <>
              {session.user.is_admin && <Link href="/admin/queue" className="hover:underline">Review queue</Link>}
              {session.user.owned_businesses.length > 0 && <Link href="/owner" className="hover:underline">My business</Link>}
              <span className="opacity-70">{session.user.display_name}</span>
              <button className="underline" onClick={() => { setSession(null); router.push("/"); }}>Sign out</button>
            </>
          ) : (
            <Link href="/login" className="hover:underline">Sign in</Link>
          )}
        </span>
      </nav>
    </header>
  );
}
