import { readable, type Fixable } from "@/lib/queue";

/** Choosing what to correct: pick the field from a list, see what it says now, type what it should say. */
export function FixFields({ id, options, field, value, unchanged, onField, onValue }: {
  id: string; options: Fixable[]; field: string; value: string; unchanged: boolean;
  onField: (field: string) => void; onValue: (value: string) => void;
}) {
  const chosen = options.find((o) => o.field === field);
  const input = { id: `${id}-value`, className: "field", value, "aria-describedby": `${id}-hint` };

  const hint = !chosen ? "Hours and details not listed can't be fixed here yet. The business's verified owner can edit them."
    : unchanged ? "That's the same as what it says now."
    : !value.trim() ? "Type the new value to apply a fix." : "Check it against the business's website or phone before applying.";

  return (
    <div className="space-y-1.5">
      <div className={chosen && chosen.input !== "long" ? "grid gap-2 sm:grid-cols-2" : "space-y-2"}>
        <div>
          <label htmlFor={`${id}-field`} className="label">What needs fixing?</label>
          <select id={`${id}-field`} className="field" value={field} onChange={(e) => onField(e.target.value)}>
            <option value="">Nothing to change here</option>
            {options.map((o) => <option key={o.field} value={o.field}>{o.label}</option>)}
          </select>
        </div>
        {chosen && (
          <div>
            <label htmlFor={`${id}-value`} className="label">It should say</label>
            {chosen.input === "status" ? (
              <select {...input} onChange={(e) => onValue(e.target.value)}>
                <option value="" disabled>Choose…</option>
                <option value="open">open</option>
                <option value="closed">closed</option>
              </select>
            ) : chosen.input === "long" ? <textarea {...input} rows={3} maxLength={2000} onChange={(e) => onValue(e.target.value)} />
              : <input {...input} type={chosen.input === "url" ? "url" : "text"} maxLength={500}
                  placeholder={chosen.input === "url" ? "https://" : undefined} onChange={(e) => onValue(e.target.value)} />}
          </div>
        )}
      </div>
      <p id={`${id}-hint`} className="break-words text-sm text-muted">
        {chosen && <>It says now: <span className="font-medium text-ink">{readable(chosen.field, chosen.current)}</span>. </>}{hint}
      </p>
    </div>
  );
}
