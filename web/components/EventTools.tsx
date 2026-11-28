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

/** People who run something get "Add event" and "My events". Everyone else can suggest one.
 *  The server enforces the same rules. */
export function EventTools() {
  const mine = useOrganizers();
  if (!mine?.length) return <Link href="/events/new" className="btn btn-secondary">Suggest an event</Link>;
  return (
    <>
      <Link href="/events/mine" className="btn btn-secondary">My events</Link>
      <Link href="/events/new" className="btn btn-primary">Add event</Link>
    </>
  );
}
