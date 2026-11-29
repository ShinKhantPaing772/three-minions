import { ShareIcon, type ShareIconName } from "@/components/ShareIcon";

/** An action on a reply, shown as its icon alone. The name is still there for screen readers,
 *  and appears as a tip when the mouse rests on it. */
export function IconAction({ icon, label, about, onClick, expanded }: {
  icon: ShareIconName; label: string; about?: string; onClick: () => void; expanded?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} aria-expanded={expanded} title={label} aria-label={about ? `${label} ${about}` : label}
      className="flex size-10 items-center justify-center text-muted transition hover:text-ink active:scale-95 aria-expanded:text-blue-ink">
      <ShareIcon name={icon} size={22} />
    </button>
  );
}
