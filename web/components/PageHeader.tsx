export function PageHeader({ eyebrow, title, children, action }: {
  eyebrow?: string; title: string; children?: React.ReactNode; action?: React.ReactNode;
}) {
  return (
    <header className="rise flex flex-wrap items-end justify-between gap-6 border-b border-line pb-8">
      <div className="space-y-3">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 className="page-title">{title}</h1>
        {children && <div className="lede">{children}</div>}
      </div>
      {action}
    </header>
  );
}
