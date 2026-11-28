import type { Metadata } from "next";
import { Geist, Geist_Mono, Newsreader } from "next/font/google";

import { ConsentBanner } from "@/components/ConsentBanner";
import { NoticeBanner } from "@/components/NoticeBanner";
import { Reveal } from "@/components/Reveal";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { SITE_NAME, SITE_URL } from "@/lib/site";

import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const newsreader = Newsreader({ variable: "--font-newsreader", subsets: ["latin"] });

const description = "Fergie's own front door: local businesses, events and the community board.";

/** Defaults for every page. Pages that are worth sharing set their own canonical URL and preview via pageMeta(). */
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_NAME, template: `%s · ${SITE_NAME}` },
  description,
  openGraph: { siteName: SITE_NAME, locale: "en_CA", type: "website", title: SITE_NAME, description, images: ["/opengraph-image"] },
  twitter: { card: "summary_large_image", title: SITE_NAME, description, images: ["/opengraph-image"] },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${newsreader.variable}`}>
      <body className="flex min-h-screen flex-col antialiased">
        <NoticeBanner />
        <SiteHeader />
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6 sm:py-16">{children}</main>
        <SiteFooter />
        <ConsentBanner />
        <Reveal />
      </body>
    </html>
  );
}
