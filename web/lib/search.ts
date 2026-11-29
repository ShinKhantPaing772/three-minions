/** The most anyone can type into a list's search box. The server holds the board to the same length. */
export const SEARCH_MAX = 100;

/** What was typed, trimmed. An address with `q` twice, or none, counts as no search. */
export const readSearch = (q: unknown) => (typeof q === "string" ? q.trim().slice(0, SEARCH_MAX) : "");

/** Lower case, without accents or apostrophes, so "ines" finds "Inès" and "seniors" finds "Seniors'". */
const plain = (text: string) => text.normalize("NFD").replace(/[̀-ͯ'’]/g, "").toLowerCase();

/** Whether every word typed appears somewhere in what's said about one thing. Searching only narrows a
 *  list. It never reorders it, so nobody is ranked above anybody else. */
export function saysAll(query: string, ...parts: (string | null | undefined)[]): boolean {
  const said = plain(parts.filter(Boolean).join(" "));
  return plain(query).split(/\s+/).filter(Boolean).every((w) => said.includes(w));
}
