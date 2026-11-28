"use client";

import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import type { Item } from "@/lib/queue";

/** Everything waiting, in the server's order (urgent first, then oldest). */
export function useQueue() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    setError(null);
    api<Item[]>("/admin/queue").then(setItems).catch((e) => setError(e instanceof Error ? e.message : "Couldn't load the queue"));
  }, []);
  useEffect(load, [load]);
  return { items, setItems, error, load };
}
