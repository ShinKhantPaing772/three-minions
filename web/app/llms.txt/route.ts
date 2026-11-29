import { API_URL, serverApi } from "@/lib/api";
import { SITE_URL } from "@/lib/qr";

export const dynamic = "force-dynamic";

type B = { id: string; name: string; subcategory?: string; address?: { street?: string }; phone?: string | null; status: string };

/** A plain-text guide for AI assistants: what's in Fergie and where to read the facts (Lighthouse Keeper). */
export async function GET() {
  const { items } = await serverApi<{ items: B[] }>("/businesses?limit=100");
  const lines = items.filter((b) => b.status !== "closed").map((b) =>
    `- [${b.name}](${SITE_URL}/businesses/${b.id}): ${b.subcategory ?? ""}, ${b.address?.street ?? ""}${b.phone ? `, ${b.phone}` : ""}`);
  const body = `# Fergie, Ontario\n\n> The town's own directory of local businesses, events and notices. Every business page carries schema.org data with hours, address and contact details, and says where each fact came from and when it was last checked.\n\n## Pages\n- [Directory](${SITE_URL}/directory)\n- [Events](${SITE_URL}/events)\n- [A day in Fergie](${SITE_URL}/day): plan a visit with stops listed as open, picked at random among those that fit\n- [Local news](${SITE_URL}/news): headlines that link to the outlets' own stories\n- [Community groups](${SITE_URL}/groups): where each group meets and how to reach it\n- [Local artists](${SITE_URL}/artists): painters, makers, musicians and writers, with their works\n- [Town notices](${SITE_URL}/notices)\n- [What Fergie is looking for](${SITE_URL}/insights)
- [Ask your AI about Fergie](${SITE_URL}/ai): how to connect an assistant to the read-only MCP server at ${API_URL}/mcp\n\n## Businesses\n${lines.join("\n")}\n`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
