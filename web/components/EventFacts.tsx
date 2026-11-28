import { Icon } from "@/components/Icon";
import { addDays, townToday } from "@/lib/eventRange";
import { sameDay, timeOnly, type Ev } from "@/lib/events";

const dayName = (iso: string, long = true) => new Date(iso).toLocaleDateString("en-CA",
  { weekday: long ? "long" : "short", month: long ? "long" : "short", day: "numeric", timeZone: "America/Toronto" });
const yearOf = (iso: string) => iso.slice(0, 4);

/** One of the big blocks: an icon, a small label, and the answer in large type. */
function Fact({ icon, label, badge, wide, strong, children }: {
  icon: "calendar" | "pin" | "ticket" | "people"; label: string; badge?: string | null; wide?: boolean; strong?: boolean; children: React.ReactNode;
}) {
  return (
    <div className={`flex gap-3 rounded-xl border p-4 ${wide ? "sm:col-span-2" : ""} ${strong ? "border-blue-ink/25 bg-blue-wash" : "border-line bg-surface"}`}>
      <span className={`flex size-9 shrink-0 items-center justify-center rounded-full ${strong ? "bg-blue-ink text-white" : "bg-bone text-ink"}`}>
        <Icon name={icon} size={17} />
      </span>
      <div className="min-w-0">
        <dt className="flex items-center gap-2 text-sm font-medium text-muted">
          {label}
          {badge && <span className="tag bg-ink text-white">{badge}</span>}
        </dt>
        <dd className="break-words text-ink">{children}</dd>
      </div>
    </div>
  );
}

const big = "font-serif text-xl leading-snug tracking-tight";

/** When, where, cost and who: what someone needs to decide whether to go. */
export function EventFacts({ event: e, ended, organizer }: { event: Ev; ended: boolean; organizer: React.ReactNode }) {
  const today = townToday();
  const startDay = e.starts.slice(0, 10);
  const soon = ended ? null : startDay === today ? "Today" : startDay === addDays(today, 1) ? "Tomorrow" : null;
  const notOn = e.event_status === "cancelled" || e.event_status === "postponed";
  const oneDay = !e.ends || sameDay(e.starts, e.ends);
  const online = e.attendance_mode === "online";

  return (
    <dl className="grid gap-3 sm:grid-cols-2">
      <Fact icon="calendar" label={notOn ? "Listed date" : "When"} badge={notOn ? null : soon} wide strong={!notOn && !ended}>
        <span className={`block ${notOn ? "line-through decoration-2" : ""}`}>
          {oneDay ? (
            <>
              <span className={`block ${big} sm:text-2xl`}>{dayName(e.starts)}, {yearOf(e.starts)}</span>
              <span className="block text-base font-semibold">{timeOnly(e.starts)}{e.ends ? ` to ${timeOnly(e.ends)}` : ""}</span>
            </>
          ) : (
            <>
              <span className={`block ${big} sm:text-2xl`}>{dayName(e.starts, false)} to {dayName(e.ends!, false)}, {yearOf(e.ends!)}</span>
              <span className="block text-base font-semibold">Starts {timeOnly(e.starts)}, ends {timeOnly(e.ends!)} on the last day</span>
            </>
          )}
        </span>
      </Fact>
      <Fact icon="pin" label="Where">
        <span className={big}>{e.location_text || (online ? "Online" : "Place not listed")}</span>
        {e.attendance_mode === "mixed" && <span className="block text-base">In person or online</span>}
      </Fact>
      <Fact icon="ticket" label="Cost">
        {e.is_free ? <span className={`${big} text-green-ink`}>Free</span>
          : e.tickets?.length ? (
            <ul>{e.tickets.map((t) => (
              <li key={t.name} className="text-base">
                <span className="text-lg font-semibold">{t.price === 0 ? "Free" : `$${t.price}`}</span> {t.name}{t.availability === "sold_out" ? " (sold out)" : ""}
              </li>
            ))}</ul>
          ) : <span className="text-base">Price not listed</span>}
      </Fact>
      {organizer && <Fact icon="people" label="Organizer" wide><span className="text-lg font-semibold">{organizer}</span></Fact>}
    </dl>
  );
}
