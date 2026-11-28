"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { useSession } from "@/components/useSession";
import { api } from "@/lib/api";
import type { Organizer } from "@/lib/events";

/** The signed-in person's organizers, or null while unknown. */
export function useOrganizers(): Organizer[] | null {
  const { session } = useSession();
  const [list, setList] = useState<Organizer[] | null>(null);
  const token = session?.token;
  useEffect(() => {
    setList(null);
    if (token) api<{ organizers: Organizer[] }>("/event-organizers").then((r) => setList(r.organizers)).catch(() => setList(null));
  }, [token]);
  return list;
}

/** "Add event" and "My events", shown to people who run something. The server enforces the same rule. */
export function EventTools() {
  if (!useOrganizers()?.length) return null;
  return (
    <>
      <Link href="/events/mine" className="btn btn-secondary">My events</Link>
      <Link href="/events/new" className="btn btn-primary">Add event</Link>
    </>
  );
}
