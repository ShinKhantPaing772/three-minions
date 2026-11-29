import type { Metadata } from "next";

import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({ title: "Add your business", description: "Ask to list a business you run in Fergie's directory.", path: "/businesses/new" });

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
