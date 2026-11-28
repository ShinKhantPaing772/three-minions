import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import { ConsentBanner } from "@/components/ConsentBanner";
import { NoticeBanner } from "@/components/NoticeBanner";
import { SiteHeader } from "@/components/SiteHeader";

import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Fergie", template: "%s · Fergie" },
  description: "Fergie's own front door: local businesses, events and the community board.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        <NoticeBanner />
        <SiteHeader />
        <main className="mx-auto max-w-5xl px-4 py-6 pb-28">{children}</main>
        <ConsentBanner />
      </body>
    </html>
  );
}
