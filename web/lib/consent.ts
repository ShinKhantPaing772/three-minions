/** Consent for first-party tracking. Accept-all style banner, remembered for six months. */
export type Consent = "accepted" | "declined";
const KEY = "fergie.consent";
const SIX_MONTHS = 1000 * 60 * 60 * 24 * 182;

function store(): Storage | null { try { return window.localStorage; } catch { return null; } }

export function getConsent(): Consent | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = store()?.getItem(KEY);
    if (!raw) return null;
    const { value, at } = JSON.parse(raw) as { value: Consent; at: number };
    return Date.now() - at < SIX_MONTHS ? value : null;
  } catch { return null; }
}

export function setConsent(value: Consent) {
  store()?.setItem(KEY, JSON.stringify({ value, at: Date.now() }));
  if (value === "declined") store()?.removeItem("fergie.visitor");
  window.dispatchEvent(new Event("fergie-consent"));
}

function randomId(prefix: string) { return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`; }

/** Headers the API uses to decide what to keep. No ids are sent without consent. */
export function trackingHeaders(): Record<string, string> {
  const consent = getConsent();
  if (consent !== "accepted") return { "x-consent": consent ?? "not_answered" };
  const s = store();
  let visitor = s?.getItem("fergie.visitor");
  if (!visitor) { visitor = randomId("v"); s?.setItem("fergie.visitor", visitor); }
  let session: string | null = null;
  try { session = sessionStorage.getItem("fergie.session_id"); if (!session) { session = randomId("s"); sessionStorage.setItem("fergie.session_id", session); } } catch { /* no session id */ }
  return { "x-consent": "accepted", "x-visitor": visitor, ...(session ? { "x-session": session } : {}) };
}

function referrerKind(): string {
  if (new URLSearchParams(location.search).get("src") === "qr") return "qr";
  const r = document.referrer;
  if (!r || r.startsWith(location.origin)) return "direct";
  if (/google|bing|duckduckgo/.test(r)) return "search_engine";
  if (/chatgpt|claude|perplexity|gemini|copilot/.test(r)) return "ai_assistant";
  if (/facebook|instagram|twitter|x\.com|reddit|whatsapp/.test(r)) return "social";
  return "other";
}

export function track(event: string, fields: Record<string, unknown> = {}) {
  const base = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
  fetch(`${base}/api/v1/track`, {
    method: "POST", keepalive: true,
    headers: { "Content-Type": "application/json", "x-referrer-kind": referrerKind(), ...trackingHeaders() },
    body: JSON.stringify({ event, ...fields }),
  }).catch(() => { /* tracking never breaks the page */ });
}
