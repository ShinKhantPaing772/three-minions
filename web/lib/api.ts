import { trackingHeaders } from "./consent";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export type User = {
  id: string;
  display_name: string;
  roles: string[];
  is_admin: boolean;
  is_demo: boolean;
  owned_businesses: string[];
};
export type Session = { token: string; user: User };
export type DemoRole = "admin" | "resident" | "owner";

const KEY = "fergie.session";

export function getSession(): Session | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

export function setSession(s: Session | null) {
  try {
    if (s) window.localStorage.setItem(KEY, JSON.stringify(s));
    else window.localStorage.removeItem(KEY);
  } catch {
    /* storage blocked: the session lasts for this page only */
  }
  window.dispatchEvent(new Event("fergie-session"));
}

/** Browser-side call to the API, with the signed-in user's token when there is one. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const session = getSession();
  const isForm = init.body instanceof FormData || init.body instanceof URLSearchParams;
  const res = await fetch(`${API_URL}/api/v1${path}`, {
    ...init,
    headers: {
      ...(init.body && !isForm ? { "Content-Type": "application/json" } : {}),
      ...(session ? { Authorization: `Bearer ${session.token}` } : {}),
      ...trackingHeaders(),
      ...init.headers,
    },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(typeof body.detail === "string" ? body.detail : `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** For detail pages: null means the record doesn't exist. An outage still throws, so it isn't reported as "not found". */
export async function serverApiIfFound<T>(path: string): Promise<T | null> {
  try {
    return await serverApi<T>(path);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

/** Server-side call for public pages (no user token), so crawlers and link previews see real content. */
export async function serverApi<T>(path: string): Promise<T> {
  const base = process.env.API_URL ?? API_URL;
  const res = await fetch(`${base}/api/v1${path}`, { cache: "no-store" });
  if (!res.ok) throw new ApiError(res.status, `API ${path} failed (${res.status})`);
  return res.json() as Promise<T>;
}

type SessionOut = { access_token: string; user: User };

function keep(out: SessionOut): Session {
  const s = { token: out.access_token, user: out.user };
  setSession(s);
  return s;
}

export async function demoLogin(role: DemoRole) {
  return keep(await api<SessionOut>(`/auth/demo/${role}`, { method: "POST" }));
}

export async function login(email: string, password: string) {
  const body = new URLSearchParams({ username: email, password });
  return keep(await api<SessionOut>("/auth/login", { method: "POST", body }));
}

export async function signup(display_name: string, email: string, password: string) {
  return keep(
    await api<SessionOut>("/auth/signup", {
      method: "POST",
      body: JSON.stringify({ display_name, email, password }),
    }),
  );
}

/** Where each role lands after signing in, unless a safe ?next= says otherwise. */
export function homeFor(user: User): string {
  if (user.is_admin) return "/admin/queue";
  if (user.owned_businesses.length) return `/owner`;
  return "/board";
}

/** Only same-site paths, so a demo link can't be used to send someone to another site. */
export function safeNext(next: string | null): string | null {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : null;
}
