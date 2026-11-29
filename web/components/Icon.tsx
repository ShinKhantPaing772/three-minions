const PATHS = {
  arrow: "M4 12h15M13 6l6 6-6 6",
  plus: "M12 5v14M5 12h14",
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6 6 18",
  search: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.5 15.5 20 20",
  phone: "M6 4h3l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v3a2 2 0 0 1-2 2A14 14 0 0 1 4 6a2 2 0 0 1 2-2Z",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3.5 2",
  chair: "M7 11V7a3 3 0 0 1 3-3h4a3 3 0 0 1 3 3v4M5 10a2 2 0 0 1 2 2v2h10v-2a2 2 0 1 1 4 0v6H3v-6a2 2 0 0 1 2-2ZM6 18v2.5M18 18v2.5",
  wheelchair: "M11 6a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM11 8v6h5l2.5 5H21M11 11h5M8.5 12a5 5 0 1 0 6.5 6.5",
  bag: "M5.5 8h13L19.5 21h-15ZM9 10V7a3 3 0 0 1 6 0v3",
  card: "M3 6h18v12H3ZM3 10h18M6.5 14.5h4",
  megaphone: "M4 10v4h3l9 5V5l-9 5H4ZM19.5 9.5a4 4 0 0 1 0 5M8 14l1.5 5",
  cross: "M6 6l12 12M18 6 6 18",
  cutlery: "M7 3v18M4.5 3v5a2.5 2.5 0 0 0 5 0V3M17 21V3c-2.5 1.5-3.5 4.500-3.500 9H17",
  pin: "M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11ZM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  calendar: "M5 6h14v14H5zM5 10h14M9 3v5M15 3v5",
  warning: "M12 4 21 20H3ZM12 10v4M12 17h.01",
  heart: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.600A4 4 0 0 1 19 10c0 5.600-7 10-7 10Z",
  ticket: "M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4ZM14 7v10",
  people: "M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7ZM3 20c0-4 2.700-6 6-6s6 2 6 6M16 11a3 3 0 0 0 0-6M18 14.500c2 .8 3 2.700 3 5.500",
};

export function Icon({ name, size = 16 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      <path d={PATHS[name]} />
    </svg>
  );
}
