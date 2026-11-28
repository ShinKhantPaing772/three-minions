/** Next.js remounts a template on each navigation, so every page eases in. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
