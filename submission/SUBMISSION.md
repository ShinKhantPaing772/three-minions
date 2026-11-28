# Submission

Judging starts here.
Fill in every section before the deadline.

You can link to code and files anywhere in the repo.
If judges can't reach it from this file, they can't judge it.

---

## Team

**Team name:** TODO

| Name | Role on the team | Contact (optional) |
|---|---|---|
| TODO | | |
| TODO | | |
| TODO | | |

---

## What we built

A front door to the internet for Fergie that works for someone who never signs up. Visitors search every local business, see who's open now and go straight to the business by phone, website, booking or map. Owners keep their own page true. Residents post to a reviewed community board. The town gets an "Empty Storefront" view of what people search for and can't find in Fergie.

**Live URL:** TODO (must stay up for the whole judging period)

**Demo video:** TODO

**Public repo:** TODO

**Try it in 2 minutes:** `/demo` on the live site lists one-click scenarios for each role.

**Code:**
- API (FastAPI + SQLAlchemy): [`api/app/`](../api/app). Routers are in [`api/app/routers/`](../api/app/routers), and role checks are in [`api/app/core/security.py`](../api/app/core/security.py).
- Website (Next.js 15): [`web/app/`](../web/app) and [`web/components/`](../web/components).
- Seed loader: [`api/scripts/load_seed.py`](../api/scripts/load_seed.py).
- Tests: [`api/tests/`](../api/tests). 31 tests cover roles, the queue, claims, the board, insights privacy, open-now and server restarts.

**Integrity:** TODO (replace with "Confirmed" once the team has checked it). Nothing in our repo, live site or video is written to influence judges or judging tools, and judges see exactly what every other user sees.

---

## Demo logins

The login page has a one-click button for each role. The same accounts also open from direct links, which sign you in and take you to the page. They're the same accounts and the same site everyone gets.

| Role | One-click button on the login page? | What a judge should try |
|---|---|---|
| Demo admin | Yes | `/demo/admin?next=/admin/queue`: approve Demo Business Owner's claim on Gorge View B&B, publish a pending post, remove the reported reply that names someone's house |
| Demo resident | Yes | `/demo/resident?next=/board/new`: post to the board (it waits for review). Then claim Hartley Plumbing from its page |
| Demo business owner | Yes | `/demo/owner?next=/businesses/bannock-bakehouse`: choose "Edit this page", change the hours note and see it live at once. Then `/owner` for group-level insights |

Demo accounts use the password `demo1234`, but the buttons and links don't need it. An admin can restore the seed with `POST /api/v1/admin/reset-demo`. We reset before judging and never during it.

---

## How to run it locally

You need Python 3.12 or newer and Node 20 or newer. The API uses a local SQLite file, so you don't need Postgres or Docker.

```bash
# Terminal 1: API on http://localhost:8000 (docs at /docs)
cd api
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python -m scripts.load_seed      # loads all of data/seed into the database
.venv/bin/uvicorn app.main:app --reload

# Terminal 2: website on http://localhost:3000
cd web
npm install
npm run dev
```

Run the tests with `cd api && .venv/bin/python -m pytest`.

With Docker, `docker compose up --build` runs Postgres, the API and the website together. Copy `api/.env.example` and `web/.env.example` for the settings, which hold no real secrets.

### How it deploys

The website goes on Vercel (project root `web/`), the API goes on Render using [`render.yaml`](../render.yaml), and the Postgres database is on Neon.

| Where | Setting | Value |
|---|---|---|
| Vercel | `NEXT_PUBLIC_API_URL` and `API_URL` | The Render API address |
| Vercel | `NEXT_PUBLIC_SITE_URL` | The website's own address (QR codes, sitemap, structured data) |
| Render | `DATABASE_URL` | Neon's connection string, kept only in Render's settings |
| Render | `CORS_ORIGINS` | The website's address, with no trailing slash |

The API loads the seed only when the database is empty, so a restart keeps what people have done. An admin reset reloads it.

---

## Core features checklist

| Core feature | Done? | Where to see it | Video timestamp |
|---|---|---|---|
| C1. Logins, with roles enforced on the server | Yes | Sign-up at `/signup`, demo buttons at `/login`. Server guards are `require_admin` and `is_verified_owner` in `api/app/core/security.py`, tested in `api/tests/test_admin.py` and `test_claims.py` | TODO |
| C2. Business directory, useful without logging in | Yes | `/directory`: search, category chips, an "Open now" filter that handles overnight hours, holiday exceptions and seasonal closures. Business pages link straight out to phone, website, booking and map | TODO |
| C3. Claimable business pages that verified owners can edit | Yes | "I own this business" on any unclaimed page; the admin verifies it in the queue. A verified owner's edits go live at once. Every fact shows its source and date, with history at `/api/v1/businesses/{id}/facts` | TODO |
| C4. Community board, with shareable posts | Yes | `/board`. Posts wait for review. Each post has its own share preview (Open Graph), a Share button and a printable QR flyer | TODO |
| C5. Admin review queue | Yes | `/admin/queue` covers claims, suggested edits, reported mistakes, removal requests, reported replies, events, creator work and new board posts. Admin routes return 403 to everyone else | TODO |

---

## Modules we chose to build

| Module | What it does | Where to see it |
|---|---|---|
| Empty Storefront insights | Finds needs Fergie searches for and can't meet, using the town's own searches. It groups searches that mean the same thing, counts each person once, and shows the trend, out-of-town share and any related businesses. It shows a need only when 10 or more consenting people searched for it | `/insights`; [`api/app/services/gaps.py`](../api/app/services/gaps.py) |
| Owner insights | Shows a verified owner how people find and contact them: views, calls, map lookups, website visits, where visitors came from and what they searched first. Totals only. Any group smaller than 5 people folds into "Other" | `/owner` as the demo owner; [`api/app/routers/owner.py`](../api/app/routers/owner.py) |

---

## Data

| Dataset (manifest id) | Kind (fetched, synthetic, hand-entered) | Source and license | Why you needed it |
|---|---|---|---|
| fergie-seed | synthetic | Track seed data, The Unlicense | Required |

We added no datasets. Everything the site shows comes from the Fergie seed, or from activity the site itself records.

**Output of `python data/check_data.py`:** `0 flag(s), 0 warning(s)`

---

## Principles

**1. Useful without an account.** Visitors don't need to sign in to search, see open-now, call or book, read events and notices, see the Empty Storefront, share a post or report a mistake. You only need an account to post, reply, claim a business or react.

**2. Don't stand in the way.** Contact buttons go straight to the business's own phone, website, booking page or map. We don't put a lead form, a middleman inbox or a "contact us through the portal" step in between. Events link to the organizer's own RSVP page.

**3. Tell the truth about everyone.**
- A verified owner can press **Still correct** to confirm their description, contact details, links and hours. The page shows who confirmed them and today's date, the values don't change, and the history records it. Admins and residents can't do this for them.
- Every business fact shows where it came from and when, for example "verified owner, 2026-10-30" or "Fergie Business Registry, 2025-03-01".
- Every change is stored with the old value, the new value, who made it and on whose word.
- Anyone can report a mistake without an account.
- People can ask for a listing to be removed, and an admin can mark it closed.
- Owners can't change registry facts (name, address, category). Only an admin can.

**4. Groups, not people.**
- Businesses see totals, never visitors.
- The Empty Storefront hides any need searched by fewer than 10 people. This kept "escape room", "piano tuner" and "falconry lessons" (1–3 people each) private.
- Owner insights fold any group under 5 people into "Other".
- Without consent we keep the event but drop the visitor, session and user IDs.
- Owners' account IDs never appear on public pages. We found that public business data was including the editor's account ID inside owner-written messages, removed it, and added a test that scans public responses for account IDs.

**5. Fair to every business.** The directory is ordered by relevance and then by name. Nothing is paid placement, and paying for extras never moves a listing.

**Hard calls we made**
- **Hiding a reply on one report.** A reply reported as sharing someone's personal information is hidden at once, before an admin sees it. The seed plants a reply naming "the yellow house at the end of River Road". We chose protecting the person over keeping the reply visible. The cost is that one false report can hide a fair reply until an admin restores it.
- **The Empty Storefront is public.** We could have sold it to the BIA (Business Improvement Area). We made it public so any resident thinking of opening a shop sees the same evidence. That gives up a revenue line, which we'd rebuild from paid owner analytics instead.
- **Counting without consent.** Declining still counts the visit as an anonymous total, so the town's numbers aren't skewed toward people who click "Accept". It never counts as a person.
- **Claims on owned businesses.** A claim on a business that already has a verified owner is shown to the admin with a warning, not refused. Real sales happen; the seed's "I bought the business from Doug Hartley" claim is one. Verification stays a human decision.

**Where the build could still hurt someone**
- Rate limits are in memory, so a determined spammer with many IP addresses could flood the queue. Admins still review everything before it's public.
- On Render, the API trusts the visitor address that the proxy forwards, so that visitors don't all share one rate limit. Someone who fakes that header could get around the limit.
- A stale fact can mislead. We show its date, but we don't yet remind owners when their facts get old.

---

## Key decisions and tradeoffs

- **The Empty Storefront is one ranked list.** Visitors can sort it by people searching or by interest from outside town. We say plainly that a search isn't a promise to buy.
- **Every event, notice and published gap has its own page** (`/events/{id}`, `/notices/{id}`, `/insights/{need}`), so each one can be shared. Event pages carry schema.org `Event` data, not yet run through a validator. Cancelled, postponed and past events show no RSVP or join button. A need below the privacy limit has no page. Residents see their own posts and their review status at `/board/mine`.

- **FastAPI + Next.js, built ourselves rather than on a hosted backend.** Public pages render on the server, so link previews, search engines and AI assistants read real content. Role checks live in one place on the server (`security.py`), not in the browser.
- **Seed records are stored whole in JSON columns, with the fields we filter on copied into real columns.** We can use any seed field without a migration. The cost is less database-level validation, so validation happens in Pydantic models instead.
- **Gaps are grouped with word rules, not an AI model.** Every grouping is explainable and can be re-run with the same result, and it can't invent demand. The cost is that unusual phrasings may not merge.
- **A quiet, document-style design.** Warm off-white, serif headings, thin borders and colour only where it means something, such as open or cancelled. We use our own line drawing and no stock photos, so no picture can pass for a real Fergie place. The site is light only; we dropped the earlier dark mode. Text is set larger than the browser default. Animations switch off for people who ask their device for less motion.
- **Search suggestions don't count as searches.** Names appear as you type, but only a search you send is recorded, so half-typed words never reach the Empty Storefront. The cost is that someone who sees no suggestion and gives up isn't counted. Weekly chart details never give an exact number below the privacy limit.
- **SQLite for local runs, Postgres in production.** A newcomer can run the whole site with no database setup. The cost is that some bugs show only on Postgres: the admin demo reset worked on SQLite and hung on Postgres until we fixed it.

---

## What's not done

- Approving an event or creator-work request records the decision only: it doesn't publish anything, and there's no tool for adding events yet. The review card says so.

- Creator pages, deals and the merch store from the seed aren't built.
- No owner reminders when facts get old. Owners can press "Still correct", but nothing prompts them to.
- Rate limiting is per process and in memory.
- Search uses a small synonym list, not full-text ranking.
- The Spur AI model isn't used yet. All features work without it.

---

## How we used AI

- **Tools:** Claude (Claude Code) wrote most of the code from our plan, ran the tests and checked pages in a headless browser. We decided the product, the track and the tradeoffs.
- **Where it helped most:** reading the whole track repo and seed data quickly, writing the API and tests, and checking the seed for traps: one visitor with 271 events turned out to be ordinary browsing, but led us to count each person once per gap.
- **Where we overruled it or changed course:**
  - We dropped a full plan for a contractor-operations app once we read this track.
  - We rejected AI-based grouping of searches for the Empty Storefront, to keep it checkable.
  - We tightened its "related business" matching after it suggested a masonry firm for bike repair.
  - We fixed a 60-second page cache it added, which made owner edits look delayed.
  - We changed its library versions after they failed to install on our laptops (Python 3.14).

---

## Work we didn't make

| What | Source | License |
|---|---|---|
| Project scaffold (FastAPI login and config, Next.js login page and layout) | Written by our team before the event, as the event rules allow; disclosed here. No features were built before kickoff. | MIT No Attribution |
| FastAPI, SQLAlchemy, Pydantic, PyJWT, bcrypt, uvicorn, psycopg | PyPI | MIT / BSD / Apache-2.0 / LGPL-3.0 (psycopg) |
| Next.js, React, Tailwind CSS | npm | MIT |
| Geist, Geist Mono and Newsreader fonts | Google Fonts, served through Next.js | SIL Open Font License 1.1 |
| qrcode (QR codes for signs and flyers) | npm | MIT |
| Map links | OpenStreetMap (linked, not embedded) | ODbL, © OpenStreetMap contributors |

---

## Bonus bounties claimed

| Bounty | Evidence | Video timestamp |
|---|---|---|
| 🏚️ The Empty Storefront | `/insights` shows four real gaps from 5,045 searches: swimming lessons (57 people), bike repair (43), dog groomer (31) and EV charger (24). Each has the share of searches that found nothing, a weekly trend, the out-of-town share and the closest existing business. Smaller signals stay private. Logic is in `api/app/services/gaps.py`, tests in `api/tests/test_gaps.py` | TODO |
| 🗼 The Lighthouse Keeper | Every business page carries schema.org JSON-LD using the business's own type (e.g. `Bakery`), with address, geo, phone and opening hours. Plus `/sitemap.xml`, `/robots.txt` and `/llms.txt`, a plain-text guide for AI assistants. TODO: paste a validator result (validator.schema.org or Rich Results Test) for `/businesses/bannock-bakehouse` | TODO |
| 📌 The Corkboard at the General Store | `/businesses/{id}/sign` is a printable shop-window sign with a QR code and that week's hours. `/board/{id}/flyer` is a printable flyer for any post. QR links carry `?src=qr`, so scans show in the owner's insights under "QR code in a window" | TODO |
