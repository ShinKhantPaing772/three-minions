"use client";

import { createContext, useContext, useEffect, useState } from "react";

import { api } from "@/lib/api";

import { useSession } from "./useSession";

export type TargetKind = "reply" | "shoutout" | "business_update";
const LABELS: Record<string, string> = { thanks: "Thanks", helpful: "Helpful" };

type Mine = { mine: Record<string, string[]>; own: Set<string>; signedIn: boolean };
const MineContext = createContext<Mine>({ mine: {}, own: new Set(), signedIn: false });

/** Asks once which of these the viewer has reacted to, for every button inside it. */
export function ReactionsProvider({ targetKind, ids, children }: { targetKind: TargetKind; ids: string[]; children: React.ReactNode }) {
  const { session } = useSession();
  const [mine, setMine] = useState<{ reacted: Record<string, string[]>; own: string[] }>({ reacted: {}, own: [] });
  const key = ids.join(",");
  useEffect(() => {
    setMine({ reacted: {}, own: [] });
    if (session && key) api<{ reacted: Record<string, string[]>; own: string[] }>(`/reactions/${targetKind}/mine?ids=${encodeURIComponent(key)}`)
      .then(setMine).catch(() => {});
  }, [session, targetKind, key]);
  return <MineContext.Provider value={{ mine: mine.reacted, own: new Set(mine.own), signedIn: !!session }}>{children}</MineContext.Provider>;
}

/**
 * Thanks and Helpful under a reply, shoutout or owner's update: totals only, never who. Pressing again takes it back.
 * On your own words the totals show without buttons, since nobody can react to what they wrote.
 */
export function Reactions({ targetKind, id, counts, own = false }: {
  targetKind: TargetKind; id: string; counts: Record<string, number> | null | undefined; own?: boolean;
}) {
  const ctx = useContext(MineContext);
  const [c, setC] = useState<Record<string, number>>(counts ?? {});
  const [pressed, setPressed] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const on = pressed ?? new Set(ctx.mine[id] ?? []);
  const kinds = Object.keys(counts ?? {}).filter((k) => LABELS[k]);
  if (!kinds.length) return null;

  async function toggle(k: string) {
    const was = on.has(k);
    setBusy(true); setMsg(null);
    try {
      setC(await api(`/reactions/${targetKind}/${id}/${k}`, { method: was ? "DELETE" : "POST" }));
      const next = new Set(on); if (was) next.delete(k); else next.add(k);
      setPressed(next);
    } catch (e) { setMsg(e instanceof Error ? e.message : "Couldn't save that. Try again."); }
    finally { setBusy(false); }
  }

  if (own || ctx.own.has(id)) {
    const said = kinds.filter((k) => c[k]).map((k) => `${LABELS[k]} ${c[k]}`);
    return said.length ? <p className="meta mt-2">{said.join(" · ")}</p> : null;
  }
  return (
    <div className="mt-2 space-y-1">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Reactions">
        {kinds.map((k) => (
          <button key={k} type="button" disabled={!ctx.signedIn || busy} aria-pressed={on.has(k)}
            title={!ctx.signedIn ? "Sign in to react" : on.has(k) ? "Tap again to take it back" : ""}
            onClick={() => toggle(k)} className={`chip !min-h-0 !px-2.5 !py-0.5 !text-xs ${on.has(k) ? "chip-on" : ""}`}>
            {LABELS[k]} <span key={c[k] ?? 0} className="pop inline-block tabular-nums">{c[k] ?? 0}</span>
          </button>
        ))}
      </div>
      {msg && <p role="status" className="text-xs text-red-ink">{msg}</p>}
    </div>
  );
}
