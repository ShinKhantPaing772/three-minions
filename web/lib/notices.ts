export const noticeKind = (kind: string) => { const s = kind.replace(/_/g, " "); return s[0].toUpperCase() + s.slice(1); };
export const noticeTitle = (n: { kind: string; street?: string | null }) => `${noticeKind(n.kind)}${n.street ? ` on ${n.street}` : ""}`;
