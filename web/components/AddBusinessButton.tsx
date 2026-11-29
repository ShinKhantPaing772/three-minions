"use client";

import Link from "next/link";

import { Icon } from "./Icon";
import { useSession } from "./useSession";

/** Shown only to someone signed in: adding a business needs an account, and reading the directory never does. */
export function AddBusinessButton() {
  const { session } = useSession();
  if (!session) return null;
  return <Link href="/businesses/new" className="btn btn-secondary"><Icon name="plus" />Add your business</Link>;
}
