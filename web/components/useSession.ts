"use client";

import { useEffect, useState } from "react";

import { getSession, type Session } from "@/lib/api";

export function useSession(): { session: Session | null; ready: boolean } {
  const [session, setS] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const read = () => setS(getSession());
    read();
    setReady(true);
    window.addEventListener("fergie-session", read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener("fergie-session", read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return { session, ready };
}
