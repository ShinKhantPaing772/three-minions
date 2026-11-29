"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { demoLogin, homeFor, login, safeNext, type DemoRole, type Session } from "@/lib/api";

const DEMOS: { role: DemoRole; label: string; hint: string }[] = [
  { role: "admin", label: "Demo admin", hint: "Work the review queue" },
  { role: "resident", label: "Demo resident", hint: "Post to the board, claim a business" },
  { role: "owner", label: "Demo business owner", hint: "Edit Bannock Bakehouse, see it go live" },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<Session>) {
    setBusy(true);
    setError(null);
    try {
      const s = await fn();
      // Back to the page that asked them to sign in, if there was one.
      router.push(safeNext(new URLSearchParams(window.location.search).get("next")) ?? homeFor(s.user));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rise mx-auto max-w-sm space-y-8">
      <div>
        <h1 className="page-title">Sign in</h1>
        <p className="mt-2 text-sm text-muted">You don&apos;t need an account to search Fergie or contact a business.</p>
      </div>

      <section className="space-y-2" aria-labelledby="demo-heading">
        <h2 id="demo-heading" className="eyebrow">Try a demo account</h2>
        {DEMOS.map((d) => (
          <button
            key={d.role}
            disabled={busy}
            onClick={() => run(() => demoLogin(d.role))}
            className="btn btn-secondary w-full flex-col !items-start !gap-0.5 !px-4 !py-3 text-left"
          >
            <span className="block text-sm font-medium">{d.label}</span>
            <span className="block text-xs font-normal text-muted">{d.hint}</span>
          </button>
        ))}
      </section>

      <form
        className="card space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => login(email, password));
        }}
      >
        <div>
          <label htmlFor="email" className="label">Email</label>
          <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
            className="field" />
        </div>
        <div>
          <label htmlFor="password" className="label">Password</label>
          <input id="password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)}
            className="field" />
        </div>
        <button disabled={busy} className="btn btn-primary w-full">
          Sign in
        </button>
      </form>

      {error && <p role="alert" className="text-sm text-red-ink">{error}</p>}
      <p className="text-sm">New in town? <Link href="/signup" className="link">Create an account</Link></p>
    </div>
  );
}
