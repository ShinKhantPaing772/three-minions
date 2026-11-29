/** Local creators, as GET /creators returns them. Only works confirmed as their own are in it. */
import type { Ref } from "@/lib/community";

export type Work = {
  id: string; title: string; medium?: string | null; series?: string | null; year?: number | null; dimensions?: string | null;
  edition?: string | null; licence?: string | null; credit_line?: string | null; open_to_selling_prints: boolean;
  price_from: number | null; depicts: Ref | null;
};
export type Creator = { id: string; name: string; discipline?: string | null; bio?: string | null; website?: string | null; works: Work[] };

/** Disciplines gathered into a few kinds, so there are only a handful of filters. */
export type Family = "art" | "craft" | "music" | "words" | "other";
export const FAMILY_LABEL: Record<Family, string> = { art: "Visual art", craft: "Craft", music: "Music", words: "Writing", other: "Other" };

export function family(discipline?: string | null): Family {
  const d = (discipline ?? "").toLowerCase();
  if (/music|song|singer|band|composer/.test(d)) return "music";
  if (/poet|writer|author/.test(d)) return "words";
  if (/carver|quilt|potter|smith|woodwork|weaver|knit/.test(d)) return "craft";
  if (/paint|photo|illustrat|watercolour|print|mosaic|artist/.test(d)) return "art";
  return "other";
}

/** Where a licence's own terms can be read. Others are only named. */
export const LICENCE_URL: Record<string, string> = { "CC BY-NC 4.0": "https://creativecommons.org/licenses/by-nc/4.0/" };

export const works = (n: number) => `${n} ${n === 1 ? "work" : "works"}`;
