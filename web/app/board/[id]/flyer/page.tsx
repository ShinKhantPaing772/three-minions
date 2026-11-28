import { notFound } from "next/navigation";

import { PrintButton } from "@/components/PrintButton";
import { serverApi } from "@/lib/api";
import { qrSvg } from "@/lib/qr";

type Post = { id: string; title: string; body: string; created: string };

/** A printable flyer for the corkboard at the general store (Corkboard bounty). */
export default async function Flyer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let p: Post;
  try { p = await serverApi<Post>(`/board/${id}`); } catch { notFound(); }
  const qr = await qrSvg(`/board/${id}`);
  return (
    <div className="mx-auto max-w-xl space-y-6 text-center print:max-w-none">
      <PrintButton />
      <p className="text-sm uppercase tracking-widest">Fergie community board</p>
      <h1 className="text-4xl font-bold">{p.title}</h1>
      <p className="text-xl whitespace-pre-line">{p.body}</p>
      <div className="mx-auto w-48" dangerouslySetInnerHTML={{ __html: qr }} />
      <p className="text-sm">Scan for updates and replies, or visit the Fergie board.</p>
    </div>
  );
}
