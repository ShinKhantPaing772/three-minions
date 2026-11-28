import type { Metadata } from "next";

/**
 * The website's own public address. Set NEXT_PUBLIC_SITE_URL in Vercel; if it's missing there,
 * fall back to Vercel's production domain so share links never point at localhost.
 */
const vercelHost = process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? (vercelHost ? `https://${vercelHost}` : "http://localhost:3000")).replace(/\/+$/, "");

export const SITE_NAME = "Fergie";

type PageMetaInput = {
  title: string;
  description: string;
  /** Path on our site, e.g. "/businesses/bannock-bakehouse". Becomes the canonical URL. */
  path: string;
  /** Title for share previews, if it should differ from the page title. */
  shareTitle?: string;
  type?: "website" | "article";
  /** Share image. Leave out on segments that have their own opengraph-image file. */
  image?: string;
};

/**
 * Title, description, canonical URL, Open Graph and Twitter card for one page.
 * Next replaces (not merges) a parent's openGraph, so every page sets the full set here.
 */
export function pageMeta({ title, description, path, shareTitle, type = "website", image = "/opengraph-image" }: PageMetaInput): Metadata {
  const ogTitle = shareTitle ?? title;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title: ogTitle, description, url: path, siteName: SITE_NAME, locale: "en_CA", type, images: [image] },
    twitter: { card: "summary_large_image", title: ogTitle, description, images: [image] },
  };
}

/** Keep share descriptions to one tidy line. */
export function clip(text: string, max = 160): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}
