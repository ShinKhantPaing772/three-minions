import { serverApiIfFound } from "@/lib/api";
import { OG_SIZE, ogCard, safely } from "@/lib/og";

export const alt = "A post on the Fergie community board";
export const size = OG_SIZE;
export const contentType = "image/png";

type Post = { title: string; neighbourhood?: string };

/** Title and neighbourhood only: never the author's name or anything from the body (groups, not people). */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await safely(() => serverApiIfFound<Post>(`/board/${id}`));
  if (!p) return ogCard({ eyebrow: "Community board", title: "Fergie community board" });
  return ogCard({ eyebrow: "Community board", title: p.title, detail: p.neighbourhood ? p.neighbourhood.replace(/-/g, " ") : undefined });
}
