"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { BackLink } from "@/components/BackLink";
import { PageHeader } from "@/components/PageHeader";
import { useSession } from "@/components/useSession";
import { api } from "@/lib/api";

type Option = { id: string; name: string };
const EMPTY = { name: "", category: "", subcategory: "", street: "", neighbourhood: "", description: "", phone: "", website: "", details: "" };

export default function NewBusiness() {
  const { session, ready } = useSession();
  const [options, setOptions] = useState<{ categories: Option[]; neighbourhoods: Option[] } | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [f, setF] = useState(EMPTY);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => { setLoadError(false); api<typeof options>("/business-requests/options").then(setOptions).catch(() => setLoadError(true)); };
  useEffect(load, []);

  if (!ready) return null;
  if (!session) return (
    <div className="empty mx-auto max-w-md space-y-4 text-center">
      <p>Sign in to add a business you run. An admin checks it before it&apos;s listed.</p>
      <Link href="/login?next=/businesses/new" className="btn btn-primary">Sign in</Link>
    </div>
  );
  if (done) return (
    <div className="empty mx-auto max-w-md space-y-4 text-center">
      <p role="status"><span className="tag tag-yellow">Waiting for review</span></p>
      <p>{done}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Link href="/requests" className="btn btn-primary">See my requests</Link>
        <Link href="/directory" className="btn btn-secondary">Back to the directory</Link>
      </div>
    </div>
  );

  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const text = (k: keyof typeof EMPTY, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="min-w-0">
      <label htmlFor={`nb-${k}`} className="label">{label}</label>
      <input id={`nb-${k}`} className="field" value={f[k]} onChange={set(k)} {...props} />
    </div>
  );

  return (
    <div className="mx-auto max-w-xl space-y-8">
      <BackLink href="/directory">Directory</BackLink>
      <PageHeader eyebrow="Local businesses" title="Add your business">
        <p className="text-sm">For a business you run. An admin checks it first. Once it&apos;s listed you&apos;re its verified owner, and you can add your hours and everything else on its page.</p>
      </PageHeader>
      {loadError ? <p role="alert" className="empty">Couldn&apos;t load the form. <button className="link" onClick={load}>Try again</button></p>
        : !options ? <p className="meta" role="status">Loading…</p> : (
      <form className="card space-y-4 sm:p-8" onSubmit={async (e) => {
        e.preventDefault(); setError(null); setBusy(true);
        const body = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() || null]));
        try { setDone((await api<{ message: string }>("/business-requests", { method: "POST", body: JSON.stringify(body) })).message); }
        catch (err) { setError(err instanceof Error ? err.message : "Couldn't send it. Check your connection and try again."); }
        finally { setBusy(false); }
      }}>
        {text("name", "Business name", { required: true, minLength: 2, maxLength: 200 })}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="min-w-0">
            <label htmlFor="nb-category" className="label">Category</label>
            <select id="nb-category" required className="field" value={f.category} onChange={set("category")}>
              <option value="" disabled>Choose one</option>
              {options.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          {text("subcategory", "Kind of business (optional)", { maxLength: 64, placeholder: "e.g. Bicycle shop" })}
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {text("street", "Street address", { required: true, maxLength: 200, placeholder: "e.g. 12 Mill Street", autoComplete: "street-address" })}
          <div className="min-w-0">
            <label htmlFor="nb-neighbourhood" className="label">Neighbourhood</label>
            <select id="nb-neighbourhood" required className="field" value={f.neighbourhood} onChange={set("neighbourhood")}>
              <option value="" disabled>Choose one</option>
              {options.neighbourhoods.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="nb-description" className="label">What you sell or do (optional)</label>
          <textarea id="nb-description" rows={3} maxLength={2000} className="field" value={f.description} onChange={set("description")} />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {text("phone", "Business phone (optional)", { type: "tel", maxLength: 40, placeholder: "519-555-0100" })}
          {text("website", "Website (optional)", { type: "url", maxLength: 500, placeholder: "https://" })}
        </div>
        <div>
          <label htmlFor="nb-details" className="label">How can an admin check you run it?</label>
          <textarea id="nb-details" required minLength={10} maxLength={1000} rows={3} className="field" value={f.details} onChange={set("details")}
            aria-describedby="nb-details-hint" />
          <p id="nb-details-hint" className="meta mt-1">For example, a business registration or a number on your sign they can call. Only admins see this, and it isn&apos;t shown after they decide.</p>
        </div>
        <button disabled={busy} className="btn btn-primary">{busy ? "Sending…" : "Send for review"}</button>
        {error && <p role="alert" className="text-sm text-red-ink">{error}</p>}
      </form>
      )}
    </div>
  );
}
