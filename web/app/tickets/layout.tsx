import type { Metadata } from "next";

// Tickets are private: whoever has the link can open one. Search engines are asked to stay out, and robots.txt says so too.
export const metadata: Metadata = { title: "Your tickets", robots: { index: false, follow: false } };

export default function TicketsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
