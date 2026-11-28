import { serverApiIfFound } from "@/lib/api";
import { OG_SIZE, ogCard, safely } from "@/lib/og";
import type { Business } from "@/lib/types";

export const alt = "A Fergie business listing";
export const size = OG_SIZE;
export const contentType = "image/png";

/** Same card for claimed and unclaimed businesses (fair to every business). */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await safely(() => serverApiIfFound<Business>(`/businesses/${id}`));
  if (!b) return ogCard({ eyebrow: "Fergie directory", title: "Local businesses in Fergie" });
  const where = [b.address?.street, b.address?.neighbourhood?.replace(/-/g, " ")].filter(Boolean).join(" · ");
  return ogCard({ eyebrow: b.subcategory ?? b.category, title: b.name, detail: where || undefined });
}
