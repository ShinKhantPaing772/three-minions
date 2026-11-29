export type CreatorSummary = {
  id: string; name: string; discipline?: string | null; bio?: string | null; website?: string | null;
  work_count: number; sells_prints: boolean;
  /** People following them, only from 5 up. */
  followers: number | null;
};

export type Work = {
  id: string; title: string; medium?: string | null; series?: string | null; year?: number | null;
  dimensions?: string | null; edition?: string | null; licence?: string | null;
  open_to_selling_prints?: boolean | null; price_from?: number | null; credit_line?: string | null;
  depicts?: { id: string; name: string } | null;
};

export type Creator = CreatorSummary & { works: Work[]; works_being_checked: number };

/** Creative Commons licences, linked to their own deed. Anything else is shown as written. */
const CC: Record<string, string> = {
  "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/",
  "CC BY-SA 4.0": "https://creativecommons.org/licenses/by-sa/4.0/",
  "CC BY-NC 4.0": "https://creativecommons.org/licenses/by-nc/4.0/",
  "CC BY-NC-SA 4.0": "https://creativecommons.org/licenses/by-nc-sa/4.0/",
  "CC BY-ND 4.0": "https://creativecommons.org/licenses/by-nd/4.0/",
  "CC BY-NC-ND 4.0": "https://creativecommons.org/licenses/by-nc-nd/4.0/",
};
export const licenceUrl = (l?: string | null) => (l ? CC[l] : undefined);

export const worksText = (n: number) => `${n} ${n === 1 ? "work" : "works"}`;
