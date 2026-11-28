/** "2026-11-19T07:42" is already Fergie time. Reading and printing it as UTC keeps the clock unchanged on any server. */
export function dateTime(local: string | undefined | null): string {
  const m = local?.match(/^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d))?/);
  if (!m) return local ?? "";
  const [, y, mo, d, h, min] = m;
  return new Date(Date.UTC(+y, +mo - 1, +d, +(h ?? 0), +(min ?? 0))).toLocaleString("en-CA", {
    timeZone: "UTC", year: "numeric", month: "short", day: "numeric",
    ...(h ? { hour: "numeric", minute: "2-digit" } : {}),
  });
}
