"use client";

import { useState } from "react";

import { API_URL } from "@/lib/api";

const EXAMPLES: { label: string; tool: string; args: Record<string, unknown> }[] = [
  { label: "Who's open right now?", tool: "search_businesses", args: { open_now: true, limit: 5 } },
  { label: "A bakery with step-free access", tool: "search_businesses", args: { query: "bakery", offers: ["step_free"] } },
  { label: "What's on this week?", tool: "upcoming_events", args: { limit: 5 } },
  { label: "Any road closures or water notices?", tool: "town_notices", args: {} },
];

/** Shows exactly what an AI assistant gets back from Fergie's MCP server, so nothing about it is hidden. */
export function McpTry() {
  const [picked, setPicked] = useState(0);
  const [out, setOut] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ex = EXAMPLES[picked];
  const request = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: ex.tool, arguments: ex.args } };

  async function run() {
    setBusy(true); setOut(null);
    try {
      const res = await fetch(`${API_URL}/mcp`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify(request) });
      const body = await res.json();
      setOut(JSON.stringify(body.result?.structuredContent ?? body, null, 2));
    } catch { setOut("Couldn't reach the server. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Example questions">
        {EXAMPLES.map((e, i) => (
          <button key={e.label} type="button" aria-pressed={picked === i} onClick={() => { setPicked(i); setOut(null); }}
            className={`chip max-w-full !whitespace-normal text-left ${picked === i ? "chip-on" : ""}`}>{e.label}</button>
        ))}
      </div>
      <p className="text-sm">Your assistant turns the question into this request to the <code className="rounded bg-bone px-1">{ex.tool}</code> tool:</p>
      <pre className="overflow-x-auto rounded-lg border border-line bg-bone p-3 text-xs leading-relaxed">{JSON.stringify(request.params, null, 2)}</pre>
      <button type="button" className="btn btn-primary" onClick={run} disabled={busy}>{busy ? "Asking…" : "Send it and see the answer"}</button>
      {out && (
        <>
          <p className="text-sm">This is what comes back. Your assistant reads it and answers you in plain words, with these links:</p>
          <pre className="max-h-96 overflow-auto rounded-lg border border-line bg-surface p-3 text-xs leading-relaxed" aria-live="polite">{out}</pre>
        </>
      )}
    </div>
  );
}
