/** The review queue's sections, and what each item asks the admin to decide. */
import { FEATURES, FIELD_NAMES as EVENT_FIELDS, repeats, when, type Ev } from "@/lib/events";

export type Change = { field: string; old: unknown; new: unknown };
export type Reason = { code: string; label: string };
export type Fact = { label: string; value: unknown; field?: string | null };
export type Item = { id: string; kind: string; submitted: string; submitted_by?: string | null; action?: string; urgent?: boolean;
  event_id?: string; event_title?: string; suggested?: boolean; revised?: string | null; revisions?: number; preview?: Change[]; edited_to?: string; submitted_by_name: string;
  details?: string; title?: string; business_id?: string; business_name?: string; proposed?: Record<string, unknown>; field?: string;
  snapshot?: string; reasons?: Record<string, number>;
  overdue?: boolean; target_days?: number; check_options?: Reason[]; checked_how?: string | null;
  conflict?: string | null; note?: string | null; can_reveal?: boolean;
  reason_options?: Record<"approve" | "reject", Reason[] | null>;
  status?: string; decided?: string | null; decided_by?: string | null; decision_reason?: string | null; appeal_waiting?: boolean;
  withheld?: "personal_info" | "turned_down" | "claim" | null; post_id?: string | null; hold_reason?: string; warning?: string;
  context?: { facts?: Fact[]; compare?: Change[]; link?: { label: string; href: string }; fixable?: Fixable[] } };
export type Fixable = { field: string; label: string; input: "text" | "url" | "long" | "status"; current: unknown };

export type Section = { slug: string; kind: string; name: string; decide: string; check: string[] };

/** In the order they're listed. `check` is advice for the admin; it never decides for them. */
export const SECTIONS: Section[] = [
  { slug: "appeals", kind: "appeal", name: "Appeals", decide: "Whether a reply that was removed should come back, now its author has answered.",
    check: ["Read what the author says before you look at the earlier decision.",
      "Decide on what the reply says and the rules, not on who wrote it.",
      "If you made the original decision, let another admin answer if one can."] },
  { slug: "reported-replies", kind: "reported_reply", name: "Reported replies", decide: "Whether a reply or comment someone reported stays up.",
    check: ["Read it together with the post or event it's on, and anything it answers.",
      "Look for someone's address, phone number or other private details. Those can hurt a person for as long as they're showing.",
      "A reply you disagree with isn't the same as one that harms someone."] },
  { slug: "removal-requests", kind: "removal_request", name: "Removal requests", decide: "Whether a business listing or event should be taken down.",
    check: ["See who is asking. A business's verified owner knows more than a passer-by.",
      "Check the claim of closure or duplication using the listed phone or website.",
      "A closed business stays on record as closed. A removed event is hidden and can be restored."] },
  { slug: "reported-mistakes", kind: "correction_flag", name: "Reported mistakes", decide: "Whether a detail on a business or event is wrong, and what it should say.",
    check: ["Compare the report with the current value shown beside it.",
      "Confirm the right value with the business or organizer before changing it.",
      "For an event, fix it on its edit page first, then mark the report."] },
  { slug: "events", kind: "event", name: "Events", decide: "Whether new events, suggestions and organizers' changes are right.",
    check: ["Urgent items are already live on the site. Check those first.",
      "For a suggestion, confirm with the organizer that it's really happening.",
      "Look for private home addresses, and links you don't recognize."] },
  { slug: "claims", kind: "claim", name: "Business claims", decide: "Whether a person really owns the business they're claiming.",
    check: ["Contact the business with the phone or website already on its listing, not details given in the claim.",
      "Look for another verified owner or other claims on the same business.",
      "A verified owner's edits go live without review, so be sure first."] },
  { slug: "new-businesses", kind: "new_business", name: "New businesses", decide: "Whether a business someone says they run should be listed.",
    check: ["Look for the same business already in the directory, perhaps under another name.",
      "Check the business is real from a public source, such as its sign, registration or website.",
      "Approving makes the sender its verified owner, so be sure they run it."] },
  { slug: "suggested-edits", kind: "edit", name: "Suggested edits", decide: "Whether a change someone suggested to a business should go live.",
    check: ["Compare the current value with the suggested one.",
      "See where the current value came from, and how old it is.",
      "If you can't confirm it from the business's website or phone, don't apply it."] },
  { slug: "shoutouts", kind: "shoutout", name: "Shoutouts", decide: "Whether a resident's recommendation shows on a business's page.",
    check: ["Look for private details, such as a staff member's full name.",
      "Check the writer isn't part of the business; the comparison facts say.",
      "Praise you wouldn't give yourself is still fine. Reject only for a reason on the list."] },
  { slug: "board-posts", kind: "board_post", name: "Board posts", decide: "Whether a new post appears on the community board.",
    check: ["Look for private details about other people.", "Open any link only if you recognize the address.",
      "If you reject it, say why. The author sees your reason."] },
  { slug: "creator-work", kind: "creator_work", name: "Creator work", decide: "Requests about a local creator's work.",
    check: ["See whether the creator sent it themselves.", "If someone else did, confirm with the creator that they agreed.",
      "Approving records your decision. It doesn't publish the work."] },
];

export const sectionFor = (kind: string) => SECTIONS.find((s) => s.kind === kind);

/** `confirm`, when there is one, is asked before the decision is saved. */
type Choice = { label: string; effect: string; confirm?: string };
export type Ask = { tag: string; question: string; approve: Choice; reject: Choice; note?: string };

const EVENT_ASKS: Record<string, Omit<Ask, "question"> & { question: (name: string) => string }> = {
  create: { tag: "New event", question: (n) => `Publish “${n}”?`, approve: { label: "Publish event", effect: "It appears in the events list and calendar." },
    reject: { label: "Don't publish", effect: "It never appears." } },
  publish: { tag: "New event", question: (n) => `Publish “${n}”?`, approve: { label: "Publish event", effect: "It appears in the events list and calendar." },
    reject: { label: "Don't publish", effect: "It never appears." } },
  edit: { tag: "Event edit", question: (n) => `Apply these changes to “${n}”?`, approve: { label: "Apply changes", effect: "The event page shows the new details." },
    reject: { label: "Reject changes", effect: "The event stays as it is." }, note: "The event still shows its old details." },
  cancel: { tag: "Cancellation", question: (n) => `Keep “${n}” cancelled?`, approve: { label: "Confirm cancellation", effect: "It stays marked Cancelled." },
    reject: { label: "Restore event", effect: "It goes back to how it was." }, note: "The event already shows as Cancelled." },
  postpone: { tag: "Postponement", question: (n) => `Keep “${n}” postponed?`, approve: { label: "Confirm postponement", effect: "It stays marked Postponed." },
    reject: { label: "Restore event", effect: "It goes back to how it was." }, note: "The event already shows as Postponed." },
  remove: { tag: "Removal", question: (n) => `Keep “${n}” taken down?`, approve: { label: "Confirm removal", effect: "It stays hidden." },
    reject: { label: "Restore event", effect: "It shows again." }, note: "The event is already hidden." },
};

/** The plain question an item asks, and what each button really does. */
export function askFor(it: Item): Ask {
  const business = it.business_name ?? "this business";
  if (it.kind === "event" && it.action && EVENT_ASKS[it.action]) {
    const { question, ...rest } = EVENT_ASKS[it.action];
    const asked = it.event_title ? question(it.event_title) : question("this event").replace(/[“”]/g, "");
    return { ...rest, tag: it.suggested ? "Suggested event" : rest.tag, question: asked };
  }
  if (it.kind === "event") return { tag: "Event request", question: "Add an event from this request?",
    approve: { label: "Approve request", effect: "Records your decision only. Nothing is published." },
    reject: { label: "Reject", effect: "Records that you turned it down." } };
  const aboutEvent = !!it.event_id && (it.kind === "correction_flag" || it.kind === "removal_request");
  switch (it.kind) {
    case "appeal": return { tag: "Appeal", question: "Should this removed reply come back?",
      approve: { label: "Restore reply", effect: "It shows again on the page." },
      reject: { label: "Keep it removed", effect: "It stays removed. The author can't appeal again." } };
    case "shoutout": return { tag: "Shoutout", question: `Show this shoutout on ${business}?`,
      approve: { label: "Publish", effect: "It shows on the business's page with the writer's display name." },
      reject: { label: "Reject", effect: "It stays off the page. The writer sees your reason." } };
    case "board_post": return { tag: "Board post", question: it.title ? `Publish “${it.title}”?` : "Publish this post?",
      approve: { label: "Publish", effect: "Everyone can see it on the board." },
      reject: { label: "Reject", effect: "It stays off the board. The author sees your reason." } };
    case "claim": return { tag: "Business claim", question: `Does ${it.submitted_by_name} own ${business}?`,
      approve: { label: "Verify owner", effect: "They can edit this business, and their edits go live at once.",
        confirm: `${it.submitted_by_name} will be able to edit ${business}, and their edits will go live without review. You can't undo this from the queue.` },
      reject: { label: "Reject", effect: "They get no access. The page doesn't change." } };
    case "new_business": return { tag: "New business", question: `Add ${it.business_name ? `“${it.business_name}”` : "this business"} to the directory?`,
      approve: { label: "Add business", effect: `It's listed in the directory, and ${it.submitted_by_name} becomes its verified owner.`,
        confirm: `${it.business_name ?? "This business"} will be listed, and ${it.submitted_by_name} will be able to edit it without review. You can't undo this from the queue.` },
      reject: { label: "Reject", effect: "Nothing is listed. They see your reason." } };
    case "edit": return { tag: "Suggested edit", question: `Change ${business}?`,
      approve: { label: "Apply edit", effect: "The suggested values go live, and the page records where they came from." },
      reject: { label: "Reject", effect: "The page stays as it is." } };
    case "correction_flag": return aboutEvent
      ? { tag: "Reported mistake", question: `Is something wrong with “${it.event_title}”?`,
        approve: { label: "Mark as fixed", effect: "Only records your decision. Fix the event on its edit page first." },
        reject: { label: "No change needed", effect: "The event stays as it is." } }
      : { tag: "Reported mistake", question: `Is something wrong on ${business}?`,
        approve: { label: "Apply fix", effect: "Saves the correction you chose above to the business page." },
        reject: { label: "No change needed", effect: "The page stays as it is." } };
    case "removal_request": return aboutEvent
      ? { tag: "Removal request", question: `Take down “${it.event_title}”?`,
        approve: { label: "Remove event", effect: "It's hidden right away. An admin can restore it." },
        reject: { label: "Keep event", effect: "It stays listed." } }
      : { tag: "Removal request", question: `Mark ${business} as closed?`,
        approve: { label: "Mark closed", effect: "The business shows as closed. Its record isn't deleted.",
          confirm: `Everyone will see ${business} as closed. You can't undo this from the queue.` },
        reject: { label: "Reject", effect: "The listing stays as it is." } };
    case "reported_reply": return { tag: "Reported reply", question: "Should this reply be removed?",
      approve: { label: "Remove reply", effect: "People can no longer see it.",
        confirm: "People will no longer be able to see this reply. Its author is told why and can appeal once." },
      reject: { label: "Keep reply", effect: "It stays up, or shows again if it was hidden. One its author deleted stays deleted." } };
    default: return { tag: "Creator work", question: "Accept this request about a creator's work?",
      approve: { label: "Approve request", effect: "Records your decision. It doesn't publish the work." },
      reject: { label: "Reject", effect: "Records that you turned it down." } };
  }
}

const NAMES: Record<string, string> = { subcategory: "Kind of business", street: "Street address", hours: "Opening hours", hours_note: "Hours note", booking_url: "Booking link", hours_exceptions: "Holiday and special hours", price_level: "Price level" };
const DAYS: Record<string, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };
export const fieldName = (k: string) => {
  const [top, sub] = k.split(".");
  const name = NAMES[top] ?? top.replace(/_/g, " ");
  return sub ? `${name}: ${DAYS[sub] ?? sub.replace(/_/g, " ")}` : name;
};
export const eventFieldName = (k: string) => EVENT_FIELDS[k] ?? k;

/** A business value in words, whatever shape it has. */
export function readable(key: string, v: unknown): string {
  if (v === null || v === undefined || v === "") return "(none)";
  if (Array.isArray(v)) {
    if (!v.length) return key.startsWith("hours") ? "Closed" : "(none)";
    if (v.every((x) => Array.isArray(x) && x.length === 2)) return (v as string[][]).map(([o, c]) => `${o}–${c}`).join(", ");
    return v.map((x) => readable(key, x)).join(", ");
  }
  if (typeof v === "object") return Object.entries(v as object).map(([k, x]) => `${DAYS[k] ?? k.replace(/_/g, " ")}: ${readable(`${key}.${k}`, x)}`).join("; ");
  return String(v);
}

/** One event value in words. */
export function eventValue(field: string, v: unknown, organizers: Record<string, string>): string {
  if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) return "(none)";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if ((field === "starts" || field === "ends") && typeof v === "string") return when(v);
  if (field === "recurrence" && typeof v === "object") return repeats({ recurrence: v } as Ev)?.rule ?? "A pattern this site can't read";
  if (field === "features" && Array.isArray(v)) return (v as string[]).map((f) => FEATURES[f] ?? f).join(", ");
  if (field === "tickets" && Array.isArray(v)) return (v as { name: string; price: number }[]).map((t) => `${t.name}: $${t.price}`).join(", ");
  if (field === "organizer" && typeof v === "object") {
    const o = v as { kind: string; id: string; name?: string };
    if (o.kind === "community") return `${o.name} (not a listed business or group)`;
    return organizers[`${o.kind}:${o.id}`] ?? `${o.kind}: ${o.id}`;
  }
  return field === "event_status" || field === "attendance_mode" ? String(v).replace(/_/g, " ") : String(v);
}

/** How long something has waited. Events that came with the listing carry no sent date. */
export function waiting(it: Item, now = Date.now()): { days: number; text: string } | null {
  if (it.id.startsWith("event:") || !it.submitted) return null;
  const days = Math.max(0, Math.floor((now - Date.parse(it.submitted)) / 864e5));
  return { days, text: days === 0 ? "Sent today" : `Waiting ${days} ${days === 1 ? "day" : "days"}` };
}

/** Why the archive leaves something's words out. */
export const WITHHELD: Record<NonNullable<Item["withheld"]>, string> = {
  personal_info: "The words aren't shown. This was reported for sharing personal information and has been removed.",
  turned_down: "The words aren't repeated here. This was turned down, so they never appeared on the site.",
  claim: "What the person wrote isn't shown after a decision, because it can include contact details.",
};

/** What happened to a decided item. `yes` is whether it was accepted, which sets the colour. */
export function outcomeFor(it: Item): { label: string; yes: boolean } {
  const yes = it.status === "approved" || it.status === "removed";
  const pick = (a: string, b: string) => ({ label: yes ? a : b, yes });
  if (it.kind === "event") {
    const words: Record<string, [string, string]> = { create: ["Event published", "Not published"], publish: ["Event published", "Not published"],
      edit: ["Changes applied", "Changes rejected"], cancel: ["Cancellation confirmed", "Event restored"],
      postpone: ["Postponement confirmed", "Event restored"], remove: ["Removal confirmed", "Event restored"], request: ["Event published", "Turned down"] };
    const [a, b] = words[it.action ?? ""] ?? ["Approved, nothing published", "Turned down"];
    return pick(a, b);
  }
  const aboutEvent = !!it.event_id;
  switch (it.kind) {
    case "board_post": return pick("Post published", "Not published");
    case "appeal": return pick("Reply restored", "Stays removed");
    case "claim": return pick("Owner verified", "Claim turned down");
    case "edit": return pick("Edit applied", "Edit not applied");
    case "correction_flag": return pick("Report accepted", "No change made");
    case "removal_request": return aboutEvent ? pick("Event removed", "Event kept") : pick("Marked closed", "Listing kept");
    case "reported_reply": return pick("Reply removed", "Reply kept");
    default: return pick("Approved, nothing published", "Turned down");
  }
}

/** Who will read the reason for a choice, so it can be written for them. */
export function readerOf(it: Item, decision: "approve" | "reject"): string {
  if (it.kind === "reported_reply") return decision === "approve" ? "The reply's author sees this reason." : "The person who reported it sees this reason.";
  if (it.kind === "appeal") return decision === "approve" ? "The author sees this reason, and so does whoever reported the reply." : "The author sees this reason.";
  if (it.kind === "removal_request" && decision === "approve") return "It's kept in the archive. Nobody is sent it.";
  if (it.id.startsWith("event:")) return "Nobody is sent this reason. It's kept in the archive.";
  if (it.kind === "board_post") return "The author sees this reason.";
  return it.submitted_by ? "The person who sent this sees this reason." : "Sent without signing in, so nobody is shown it. It's kept in the archive.";
}
