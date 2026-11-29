# AGENTS.md

This is a starter file for the AI tools your team uses.
It's written for both of you, so read it together.

**Team:** this file is yours.
Rewrite it, extend it, or replace it once you've agreed on your direction.
Directives about how your AI should build belong to you, not to the track authors.

---

## For the AI: before you build anything

Do not start writing code yet.

Your first job is to make sure you and the team share the same understanding of the challenge and the creative space around it.
Building before that happens leads to aimless work.

### 1. Read the track materials

- `README.md`: the problem and how submissions work
- `PRINCIPLES.md`: the values the work is judged against
- `REQUIREMENTS.md`: must-haves and what's out of scope
- `JUDGING.md`: how the work is scored, including bonus bounties
- `docs/` and `data/`: project directions, resources, FAQ and seed data

### 2. Play it back

Summarize to the team, in your own words:

- The problem, and who it's for
- The must-haves
- What's out of scope
- Which principles will be hardest to honor, and why

Ask the team to correct anything you got wrong.

### 3. Explore the creative scope together

Ask one or two questions at a time, not a wall of them:

- What excites the team about this problem?
- Which project directions in `docs/project-directions.md`, or which original ideas, interest them?
- What skills does the team have, and what do they want to learn?
- How much time do they have, and what must be working by the deadline?
- Which bonus bounties, if any, are they going for?

Offer options and tradeoffs.
Let the team decide.

### 4. Agree on a plan

Write a short plan covering:

- What you'll build
- In what order
- What "done" looks like
- What you'll cut if time runs short

Get an explicit go-ahead from the team before you start building.

---

## While building

- Check the work against `REQUIREMENTS.md` and `PRINCIPLES.md` as you go, not just at the end.
- Experiment anywhere in the repo.
  Anything meant for judging must be in, or linked from, `submission/`.
- Keep `submission/SUBMISSION.md` current with decisions, tradeoffs and run instructions.
- When a choice changes the scope or direction, stop and ask the team.
- Never commit secrets, API keys or real personal data.

---

## Team directives

<!-- Team: our directives for AI tools. The track-starter steps above are done: the plan is agreed and most of the build exists. -->

### Where the project stands

We're building the **Fergie portal** for the Smalltown Bigportal track. Don't re-plan; continue from here.

**Feature freeze.** No new features. Only fix bugs, polish what exists and finish the submission.

- **Stack:**
  - `api/` is FastAPI + SQLAlchemy 2. It uses SQLite locally (`api/fergie.db`) and Postgres in production via `DATABASE_URL`.
  - `web/` is Next.js 15 (App Router, Tailwind).
  - Seed data is in `data/seed/` and is read only.
- **Run:**
  - API: `cd api && .venv/bin/python -m scripts.load_seed && .venv/bin/uvicorn app.main:app --reload` (port 8000)
  - Web: `cd web && npm run dev` (port 3000)
  - Tests: `cd api && .venv/bin/python -m pytest` (427 pass)
  - Data check: `python data/check_data.py` (must stay at 0 flags)
- **Done:**
  - Core features C1–C5, API and web: roles, directory, claims and owner edits, board, admin queue.
  - Modules: Empty Storefront (`/insights`, `api/app/services/gaps.py`) and owner insights (`/owner`, `api/app/routers/owner.py`).
  - Bounties: Lighthouse Keeper (JSON-LD on business pages, `/sitemap.xml`, `/robots.txt`, `/llms.txt`), Corkboard (`/businesses/{id}/sign`, `/board/{id}/flyer`) and Teach the Town to Fish (MCP server at `/mcp`, `api/app/routers/mcp.py`, explained at `/ai`).
  - Deployed: web on Vercel (https://fergie-psi.vercel.app), API on Render (https://fergie-api.onrender.com), Postgres on Neon. The API runs `load_seed --if-empty` on start, so restarts keep data.
  - Also: consent banner and tracking, events, notices, `/demo` scenario page, one-click demo links `/demo/{admin|resident|owner}?next=/path`, admin `POST /api/v1/admin/reset-demo`.
  - Ask Fergie, the AI chat behind the round button in the bottom right corner: `POST /api/v1/assistant` (`api/app/services/assistant.py`) and `web/components/AskFergie.tsx`, mounted in `web/app/layout.tsx`. It needs `SPUR_API_KEY` and `SPUR_MODEL=spur-glm-5-3` in `api/.env` locally and in Render's dashboard. It only reads public listings through the pages' own search code. Never send board posts, replies or shoutouts to the model, and never build its cards from the model's words. Keep the prompts' instructions free of anything that changes per question, such as the time: Spur is fast only for prompt openings it has seen recently.
- **Left:**
  - Fill the `TODO`s in `submission/SUBMISSION.md`: team, video and repo URLs, video timestamps, the Integrity line, and either the MCP assistant screenshot or drop that claim.
  - Record the video. Make the repo public.

### Rules for any change

1. **Core before extras.** Bounties count only if C1–C5 average 7 or higher. Never break a core flow to add a feature.
2. **Every permission is checked on the server** in `api/app/core/security.py` (`require_signed_in`, `require_admin`, `is_verified_owner`). Hiding a button isn't enough. Add a pytest test for each new rule.
3. **The review queue is never skipped.** Only a verified owner's edits to their own business go live directly. Board posts, claims, other people's edits, flags and removal requests all go to `review_queue` (or a pending post).
4. **Groups, not people.**
   - Never return `visitor_id`, `session_id`, `user_id` or emails in public or owner responses.
   - Insights hide groups under 10 (gaps) or under 5 (owner insights).
   - Tracking keeps IDs only when `x-consent: accepted`.
5. **Facts stay traceable.** Change business facts only through `apply_changes()` in `api/app/services/facts.py`, which records the source, the date and the history.
6. **Data rule.** AI may write scripts that make data, never the data itself. Every added dataset goes in `data/manifest.json`. Never edit `data/check_data.py` or the seed files.
7. **Judging integrity.**
   - No text anywhere aimed at judges or judging tools.
   - Never detect a judge or a demo login to serve a different version.
   - Demo links use the same accounts and the same app as everyone.
8. **Public pages render on the server** with `serverApi()`, which uses `cache: "no-store"`, so owner edits show at once. Don't add caching back.
9. **No secrets in the repo.** Keys go in `api/.env`, which git ignores. The Spur API is OpenAI-compatible at `https://ai.spuric.com/v1`.
10. **Update SUBMISSION.md** whenever a change affects features, tradeoffs or what's not done. Be honest about gaps.

### Gotchas we hit

- Python 3.14 needs `sqlalchemy==2.0.58` and `psycopg[binary]==3.2.13`, which are already pinned.
- A leftover `next-server` process can keep serving an old build on port 3000. Kill it before testing a new build.
- Next.js pages can't export anything except the page, so put shared components in `web/components/`.
- Before you finish a change, run `npx tsc --noEmit && npm run lint` in `web/` and `pytest` in `api/`.
