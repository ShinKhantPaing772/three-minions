export type Business = {
  id: string; name: string; category: string; subcategory?: string; description?: string; status: string;
  address?: { street?: string; neighbourhood?: string; town?: string; province?: string };
  geo?: { lat: number; lon: number }; phone?: string | null; website?: string | null; booking_url?: string | null;
  hours?: Record<string, string[][]> | null; hours_note?: string | null; price_level?: string | null;
  tags?: string[]; payment?: string[]; attributes?: Record<string, unknown>;
  owner_content?: { text?: string; edited?: string } | null; deals?: { title?: string; text?: string }[];
  claim_status: string; open_now: boolean | null; schema_type?: string; last_updated?: string;
  today: { day: string; ranges: string[][]; note?: string | null; in_season: boolean };
  sources?: { fields: string[]; source: string; as_of: string }[];
};
export type Category = { id: string; name: string; count: number };
