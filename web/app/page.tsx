import Link from "next/link";

import { serverApi } from "@/lib/api";

type Town = { name: string; nickname?: string; summary?: string; population?: number };

export default async function Home() {
  let town: Town | null = null;
  try {
    town = await serverApi<Town>("/town");
  } catch {
    town = null;
  }
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold">{town?.name ?? "Fergie"}</h1>
        {town?.summary && <p className="max-w-prose opacity-80">{town.summary}</p>}
      </div>
      <form action="/directory" className="flex gap-2 max-w-lg">
        <label htmlFor="q" className="sr-only">Search Fergie</label>
        <input id="q" name="q" placeholder="Plumber, bakery, open now…"
          className="flex-1 rounded-md border border-black/15 dark:border-white/20 bg-transparent px-3 py-2" />
        <button className="rounded-md bg-foreground text-background px-4">Search</button>
      </form>
      <p className="text-sm"><Link href="/demo" className="underline">Try the demo</Link> · <Link href="/login" className="underline">Sign in</Link></p>
    </div>
  );
}
