import type { Metadata } from "next";

// What a ticket's QR code opens. Private, so search engines are asked to stay out.
export const metadata: Metadata = { title: "Fergie ticket", robots: { index: false, follow: false } };

export default function ScannedLayout({ children }: { children: React.ReactNode }) {
  return children;
}
