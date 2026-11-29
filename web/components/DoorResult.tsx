import { timeOnly } from "@/lib/events";
import { people } from "@/lib/tickets";

export type DoorCounts = {
  signups: number; people: number; checked_in_signups: number; checked_in_people: number; capacity: number | null; spots_left: number | null;
};
export type DoorAnswer = {
  result: "checked_in" | "already" | "cancelled" | "other_event" | "not_found" | "undone";
  code?: string; shown_code?: string; name?: string; party?: number; checked_in?: string | null; event_title?: string | null;
  counts?: DoorCounts;
};

const LOOKS: Record<DoorAnswer["result"], string> = {
  checked_in: "bg-green-wash text-green-ink border-green-ink", already: "bg-yellow-wash text-yellow-ink border-yellow-ink",
  cancelled: "bg-red-wash text-red-ink border-red-ink", other_event: "bg-red-wash text-red-ink border-red-ink",
  not_found: "bg-red-wash text-red-ink border-red-ink", undone: "bg-bone text-ink border-ink",
};

function headline(a: DoorAnswer): string {
  switch (a.result) {
    case "checked_in": return "Checked in";
    case "already": return `Already checked in${a.checked_in ? ` at ${timeOnly(a.checked_in)}` : ""}`;
    case "cancelled": return "This ticket was cancelled";
    case "other_event": return a.event_title ? `This ticket is for ${a.event_title}` : "This ticket is for another event";
    case "not_found": return "No ticket has that code";
    case "undone": return "Check-in undone";
  }
}

/** One scan's answer, in words as well as colour. */
export function DoorResult({ answer, onUndo, busy }: { answer: DoorAnswer; onUndo?: () => void; busy?: boolean }) {
  return (
    <div role="status" aria-live="assertive" className={`space-y-1 rounded-lg border-2 px-4 py-4 ${LOOKS[answer.result]}`}>
      <p className="text-2xl font-bold">{headline(answer)}</p>
      {answer.name && <p className="text-lg"><strong>{answer.name}</strong>{answer.party ? ` · ${people(answer.party)}` : ""}</p>}
      {answer.shown_code && <p className="font-mono text-sm">{answer.shown_code}</p>}
      {answer.result === "not_found" && <p className="text-sm">Check the code with the person and try again.</p>}
      {answer.result === "checked_in" && onUndo && (
        <button type="button" disabled={busy} className="link text-sm" onClick={onUndo}>Undo, that was a mistake</button>
      )}
    </div>
  );
}
