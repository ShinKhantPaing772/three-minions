"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { demoLogin, homeFor, login, type DemoRole, type Session } from "@/lib/api";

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
      router.push(homeFor(s.user));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-sm space-y-8 py-6">
      <div>
        <h1 className="text-2xl font-semibold">Sign in</h1>
        <p className="text-sm opacity-70">You don&apos;t need an account to search Fergie or contact a business.</p>
      </div>

      <section className="space-y-2" aria-labelledby="demo-heading">
        <h2 id="demo-heading" className="text-xs uppercase tracking-wide opacity-60">Try a demo account</h2>
        {DEMOS.map((d) => (
          <button
            key={d.role}
            disabled={busy}
            onClick={() => run(() => demoLogin(d.role))}
            className="w-full rounded-md bg-foreground text-background px-4 py-2 text-left disabled:opacity-50"
          >
            <span className="block text-sm font-medium">{d.label}</span>
            <span className="block text-xs opacity-80">{d.hint}</span>
          </button>
        ))}
      </section>

      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => login(email, password));
        }}
      >
        <label htmlFor="email" className="block text-sm">Email</label>
        <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
          className="w-full rounded-md border border-black/15 dark:border-white/20 bg-transparent px-3 py-2 text-sm" />
        <label htmlFor="password" className="block text-sm">Password</label>
        <input id="password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)}
          className="w-full rounded-md border border-black/15 dark:border-white/20 bg-transparent px-3 py-2 text-sm" />
        <button disabled={busy} className="w-full rounded-md border border-black/15 dark:border-white/20 py-2 text-sm">
          Sign in
        </button>
      </form>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <p className="text-sm">New in town? <Link href="/signup" className="underline">Create an account</Link></p>
    </div>
  );
}
