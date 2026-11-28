import { serverApi } from "@/lib/api";
import { OG_SIZE, ogCard, safely } from "@/lib/og";

export const alt = "Fergie: local businesses, events and the community board";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image() {
  const town = await safely(() => serverApi<{ name: string; nickname?: string }>("/town"));
  return ogCard({
    eyebrow: town?.nickname ?? "Ontario",
    title: town?.name ?? "Fergie",
    detail: "Local businesses, events and the community board",
  });
}
