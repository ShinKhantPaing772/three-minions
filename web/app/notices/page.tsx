import type { Metadata } from "next";

import { serverApi } from "@/lib/api";

export const metadata: Metadata = { title: "Notices", description: "Official notices from the Town of Fergie: closures, outages, water and parking." };

export type Notice = { id: string; kind: string; severity: string; issued: string; expires?: string | null; resolved?: string | null;
  street?: string; neighbourhood?: string; text: string; source: string };

function Item({ n }: { n: Notice }) {
  return (
    <li className="rounded-lg border border-black/10 dark:border-white/15 p-4 text-sm">
      <p className="font-medium capitalize">{n.kind.replace(/_/g, " ")}{n.street ? ` · ${n.street}` : ""}</p>
      <p>{n.text}</p>
      <p className="text-xs opacity-60 mt-1">{n.source} · issued {n.issued.replace("T", " ")}{n.resolved ? ` · resolved ${n.resolved.replace("T", " ")}` : ""}</p>
    </li>
  );
}

export default async function Notices() {
  const { active, recent } = await serverApi<{ active: Notice[]; recent: Notice[] }>("/notices");
  return (
    <div className="space-y-6 max-w-2xl">
      <h1 className="text-2xl font-semibold">Town notices</h1>
      <section className="space-y-2"><h2 className="font-semibold">In effect now</h2>
        {active.length ? <ul className="space-y-2">{active.map((n) => <Item key={n.id} n={n} />)}</ul> : <p className="text-sm opacity-70">No active notices.</p>}
      </section>
      <section className="space-y-2"><h2 className="font-semibold">Recent</h2><ul className="space-y-2">{recent.map((n) => <Item key={n.id} n={n} />)}</ul></section>
    </div>
  );
}
