"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { signup } from "@/lib/api";

export default function SignupPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="mx-auto max-w-sm space-y-2 py-6"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await signup(name, email, password);
          router.push("/board");
        } catch (err) {
          setError(err instanceof Error ? err.message : "Sign-up failed");
        } finally {
          setBusy(false);
        }
      }}
    >
      <h1 className="text-2xl font-semibold mb-4">Create an account</h1>
      <label htmlFor="name" className="block text-sm">Name shown on your posts</label>
      <input id="name" required minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)}
        className="w-full rounded-md border border-black/15 dark:border-white/20 bg-transparent px-3 py-2 text-sm" />
      <label htmlFor="email" className="block text-sm">Email</label>
      <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
        className="w-full rounded-md border border-black/15 dark:border-white/20 bg-transparent px-3 py-2 text-sm" />
      <label htmlFor="password" className="block text-sm">Password (8 characters or more)</label>
      <input id="password" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)}
        className="w-full rounded-md border border-black/15 dark:border-white/20 bg-transparent px-3 py-2 text-sm" />
      <button disabled={busy} className="w-full rounded-md bg-foreground text-background py-2 text-sm disabled:opacity-50">
        Create account
      </button>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </form>
  );
}
