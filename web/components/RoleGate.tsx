"use client";

import Link from "next/link";

import type { User } from "@/lib/api";

import { useSession } from "./useSession";

/** Hides a page from the wrong role in the browser. The API enforces the same rule on the server. */
export function RoleGate({ allow, children }: { allow: (u: User) => boolean; children: React.ReactNode }) {
  const { session, ready } = useSession();
  if (!ready) return null;
  if (!session || !allow(session.user)) {
    return (
      <div className="empty mx-auto max-w-md space-y-4 text-center">
        <p>You need a different account to see this page.</p>
        <Link href="/login" className="btn btn-primary">Sign in</Link>
      </div>
    );
  }
  return <>{children}</>;
}
