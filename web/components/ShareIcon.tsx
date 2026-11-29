/** Plain line icons for the share choices and reply actions, all one weight and in the text colour. */
const ICONS = {
  share: "M12 15V4M8 8l4-4 4 4M6 12v8h12v-8",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  email: "M4 6h16v12H4zM4 7l8 6 8-6",
  text: "M4 5h16v11H10l-4 4v-4H4z",
  whatsapp: "M4 20l1.4-4.2A8 8 0 1 1 8.4 18.7zM9.500 9c0 3 2.500 5.500 5.500 5.500",
  facebook: "M15 5h-1.5A3 3 0 0 0 10.500 8v12M8 12h6",
  more: "M6 12h.01M12 12h.01M18 12h.01",
  gmail: "M4 18V7l8 6 8-6v11",
  outlook: "M4 10l8-6 8 6v10H4zM4 10l8 6 8-6",
  mailapp: "M4 5h16v14H4zM4 9h16M7 7h.01",
  copy: "M9 9h11v11H9zM15 9V4H4v11h5",
  reply: "M9 7l-5 5 5 5M4 12h10a6 6 0 0 1 6 6",
  edit: "M4 20v-4L15 5l4 4L8 20zM13 7l4 4",
  delete: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
  report: "M6 21V4h12l-3 4 3 4H6",
};

export type ShareIconName = keyof typeof ICONS;

/** Whatever uses an icon names it, in text or a label, so the drawing is hidden from screen readers. */
export function ShareIcon({ name, size = 20 }: { name: ShareIconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === "more" ? 2.5 : 1.5}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      <path d={ICONS[name]} />
    </svg>
  );
}
