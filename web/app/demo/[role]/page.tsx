"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { demoLogin, homeFor, safeNext, type DemoRole } from "@/lib/api";

const ROLES: DemoRole[] = ["admin", "resident", "owner"];

/**
 * One-click demo link: /demo/{admin|resident|owner}?next=/some/page
 * Signs in as the seed's demo account (the same account the login-page buttons use)
 * and opens the page in ?next=. Nothing about the app changes for demo users.
 */
function DemoSignIn() {
  const { role } = useParams<{ role: string }>();
  const next = safeNext(useSearchParams().get("next"));
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ROLES.includes(role as DemoRole)) {
      setError("That demo link isn't right. Use admin, resident or owner.");
      return;
    }
    demoLogin(role as DemoRole)
      .then((s) => router.replace(next ?? homeFor(s.user)))
      .catch((e) => setError(e instanceof Error ? e.message : "Couldn't sign in to the demo account"));
  }, [role, next, router]);

  if (error) {
    return (
      <div className="empty mx-auto max-w-md space-y-4 text-center">
        <p role="alert">{error}</p>
        <Link href="/login" className="btn btn-secondary">Go to the sign-in page</Link>
      </div>
    );
  }
  return <p className="meta text-center">Signing in to the demo {role} account…</p>;
}

export default function DemoPage() {
  return (
    <Suspense fallback={null}>
      <DemoSignIn />
    </Suspense>
  );
}
