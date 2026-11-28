# Role: Front end + UX

Instructions for the AI working with the **Front end + UX** teammate.
The team-wide rules stay in `AGENTS.md`. This file adds only what's specific to this role.
Other teammates can keep their own file next to this one (`docs/roles/<role>.md`).

Sources: the team plan doc ("Fergie Portal Team Plan") and the task board ("ContractorOS Task Board", Tasks sheet), read on 2026-11-27.
If the board and this file disagree, the board wins. Tell the teammate and update this file.

---

## What this role owns

Everything a resident or visitor sees, and how the work is shown to judges.
Every public page must work on a phone (375 px) with no account, and look good when shared.

**Stack:** `web/` is Next.js 15 + Tailwind, hosted on Vercel.
The API in `api/` is Python (Pydantic, SQLAlchemy, JWT) on Render with Postgres, and the other two teammates own it.
Base path is `/api/v1`. The API contract lives in `docs/api-contracts.md` (task F2, from AI + Data).

## My tasks (from the board)

Ordered by when they're due. P0 = must, P1 = should.

| ID | Due | Pri | Task | Done when | Rubric |
|---|---|---|---|---|---|
| F4 | Fri 11 PM | P0 | Public layout from `data/seed/town.json` (name, nickname, summary). Nav: Directory, Events, Board, Notices, Sign in. Phone-first. Login page with three one-click buttons (Demo admin / resident / business owner) calling `POST /api/v1/auth/demo/{role}` | All three buttons sign in; every public page works signed out | C1, B3 |
| F5 | Sat 1 AM | P0 | Server-render public pages so crawlers and link previews see real content. A `generateMetadata` helper (title, description, canonical URL, Open Graph, Twitter card) for a business, a board post and an event, plus an OG image via `next/og` | A shared link shows a proper preview (test with a link-preview checker) | C4, Lighthouse |
| S2 | Sat 1 PM | P0 | `/directory`: search box, category chips, open-now toggle. `/businesses/[id]`: description, address + map link, hours with today highlighted and open-now, buttons out to website, `tel:` phone and booking. A source + freshness note on **every fact**, from `sources` and `last_updated`. "Claim this business" and "Report a mistake" buttons | Ready for preliminary judging | C2, C3, B1 |
| S6 | Sat 5 PM | P0 | `/board` list with kind and neighbourhood filters; `/board/[id]` with replies and reactions; a compose form for signed-in residents that shows "Waiting for review" after posting. Share button (`navigator.share`, copy-link fallback). Each post has its own OG title, description and image | A post previews well in a messaging app | C4 |
| S10 | Sat 7 PM | P1 | `/events` (this weekend first, recurring handled, cancelled/moved marked via `event_status` and `previous_starts`, links to organizer or `rsvp_url`). `/notices` plus a site-wide banner for active high-severity notices (not expired or resolved) | Linked to organizers | B3 |
| N3 | Sat 11 PM | P0 | **Lighthouse Keeper.** JSON-LD on every business page (`schema_type`, name, address, geo, telephone, url, `openingHoursSpecification` incl. exceptions, `priceRange`, `sameAs`) and event JSON-LD. `app/sitemap.ts`, `robots.ts`, `/llms.txt` summarising the directory | Passes the Schema.org validator and Google Rich Results Test; screenshots saved for SUBMISSION.md | Lighthouse |
| N2 | Sun 1 AM | P0 | **Empty Storefront + owner insights pages.** `/insights`: demand gaps from `GET /insights/gaps` as ranked cards with evidence (example queries, visitor counts, weekly trend sparkline, out-of-town share, nearest existing business). `/owner/[businessId]/insights` for verified owners: group-level stats and weekly summary | A gap card convinces someone deciding whether to open a shop | Storefront, A2, B3 |
| N4 | Sun 2 AM | P1 | **Corkboard.** `/businesses/[id]/sign`: print-ready page (CSS `@media print`) with name, hours and a QR code to the page. `/board/[id]/flyer`: post + QR. QR links carry `?src=qr` so scans show up in owner insights | Prints cleanly; scans land on the page | Corkboard |
| D2 | Sun 11 AM | P0 | `/demo` "Try Fergie in 2 minutes": per role, 2–3 scenario cards, each a one-click link (e.g. `/demo/owner?next=/businesses/<id>/edit`) with one line on what to try and what should happen. Linked from the footer, README and SUBMISSION.md | Every link works from a logged-out private window | A3, B4, C1 |
| M4 | Sun 12 PM | P0 | Phone polish: every page usable at 375 px, loading and error states with retry, empty states that say what to do next, a friendly 404, no dead-end links. Check as visitor, resident, owner, admin | Clean at 375 px | A3, B3 |
| M6 | Sun 12 PM | P0 | Fill in every section of `submission/SUBMISSION.md` | Nothing left blank | B4, Eligibility |
| X3 | Sun 2:30 PM | P0 | Record the demo video on the live site, note timestamps for SUBMISSION.md | Uploaded by 2:30 PM | B4, Eligibility |

Shared tasks (All): K2 kickoff reading, S5 preliminary judging pass (Sat 1 PM), M5 harm review, X1/X2 live walkthrough, X5 submit by 3 PM.

**Cut first:** Corkboard flyers (keep the QR shop signs), then event filters.
**Rule:** if the core isn't solid by **Saturday 7 PM**, the night goes to fixing core pages (F4, S2, S6), not bounties. Bounties score nothing if C1–C5 average under 7.

## Who I depend on

| I need | From | Task |
|---|---|---|
| Search, categories, open-now, business detail | AI + Data | S1 |
| Owner insights API (buckets under 10 visitors hidden) | AI + Data | S11 |
| `GET /insights/gaps` | AI + Data | N1 |
| Tracking endpoint `POST /track` and the consent rules | AI + Data | S8 |
| Auth, roles, `/auth/demo/{role}` | Web + Infra | F3, D1 |
| Claim / edit endpoints | Web + Infra | S3 |
| Board API | Web + Infra | S4 |
| Admin queue API (I don't build its page unless asked) | Web + Infra | S7 |
| Flag a mistake, per-fact history | Web + Infra | S9 |

Until an endpoint exists, build against the example JSON in `docs/api-contracts.md`. Never hard-code seed records into pages.

---

## Rules for this role

These come from `PRINCIPLES.md`, `REQUIREMENTS.md` and `JUDGING.md`. Each one is something the front end can get wrong.

**Useful without an account (P1)**
- Every public page renders signed out, server-side, with real content.
- Sign-in prompts only appear where an action needs one (post, claim, flag as a resident). Never gate reading.

**Don't stand in the way (P2)**
- Contact buttons go straight to the business's own site, `tel:` link or booking URL. No interstitial page, no "sign in to see the phone number".
- News stories link out to the outlet. Show the headline and summary, not a copy of the article.

**Tell the truth (P3)**
- Every fact on a business page shows its source and how fresh it is.
- `hours: null` means **unknown**. Show "Hours not known", never "Closed". An empty list for a day means closed that day.
- Respect `hours_exceptions`, `seasonal` and `status: closed` in open-now badges **and** in JSON-LD. Never emit hours, prices or facts the data doesn't have.
- "Report a mistake" is on every business page.

**Groups, not people (P4)**
- Insights pages show only what the API returns: group-level numbers, small counts already hidden. Don't compute anything per person in the browser.
- Share previews and OG images never include a resident's name or personal details beyond what's already public on the post.
- The consent banner must make declining as easy as accepting, and declining must really stop the tracking cookie.

**Fair to every business (P5)**
- JSON-LD, share previews, QR signs and directory listings work the same for unclaimed businesses as for claimed ones.
- Directory ordering never depends on payment or claim status. Paid extras are only decoration and analytics on the business's own page.

**Bounty evidence (save as you go)**
- Lighthouse Keeper needs two things: validator screenshots **and** a screenshot of an AI assistant correctly answering "who does this, where, and when are they open?" from one of our live pages.
- Empty Storefront: the gap view should also have a **public** summary (group-level), because the bounty is about convincing an entrepreneur or BIA, not only an admin.
- Corkboard: a photo or screenshot of a printed sign, and a scan landing on the page.

**Judging integrity (disqualifies the whole team)**
- `/demo` links use the same demo accounts and the same app as everyone. Never detect a judge, bot or demo login and serve something different.
- No text anywhere (pages, alt text, metadata, `llms.txt`, comments, the video) written to influence judges or judging tools. `llms.txt` describes the town's directory, nothing else.
- A "You're using a demo account" banner with Sign out is fine; it shows for every user of that account.

**Data**
- Don't type records into files. If a page needs data the seed doesn't have, ask AI + Data for a script and a manifest entry.
- Images: placeholders or our own drawings. The Met works in `data/open/` keep their maker and museum credit and are never attached to a Fergie creator.
- OpenStreetMap tiles or data need "© OpenStreetMap contributors" with a link, including on printed signs if a map is on them.

## Before marking a task done

1. Check it at 375 px and on desktop, signed out and as the relevant demo role.
2. Check every link on the page goes somewhere (no dead ends).
3. Check it on the live URL, not only locally.
4. Update the task's status on the board, and note anything SUBMISSION.md should mention (decisions, tradeoffs, what's mocked).
