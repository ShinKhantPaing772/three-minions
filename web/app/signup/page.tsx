"use client";

import Link from "next/link";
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
      className="rise card mx-auto max-w-sm space-y-3 sm:p-8"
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
      <h1 className="page-title !mb-6">Create an account</h1>
      <div>
        <label htmlFor="name" className="label">Name shown on your posts</label>
        <input id="name" required minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)}
          aria-describedby="name-hint" className="field" />
        <p id="name-hint" className="mt-1 text-sm text-muted">Everyone can see this. Names of the town, its businesses and groups, or site staff are reserved.</p>
      </div>
      <div>
        <label htmlFor="email" className="label">Email</label>
        <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
          className="field" />
      </div>
      <div>
        <label htmlFor="password" className="label">Password (8 characters or more)</label>
        <input id="password" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)}
          className="field" />
      </div>
      <p className="text-sm text-muted">
        By creating an account you agree to our <Link href="/privacy" className="link">privacy and terms</Link>.
      </p>
      <button disabled={busy} className="btn btn-primary w-full">
        {busy ? "Creating account…" : "Create account"}
      </button>
      {error && <p role="alert" className="text-sm text-red-ink">{error}</p>}
    </form>
  );
}
