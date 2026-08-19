# HQ — Personal Command Center Dashboard — Design Spec

Date: 2026-08-19

## Purpose

A daily dashboard ("HQ") the user uses as a home base across recruiting, coursework,
and side projects. Must be a real, deployed, multi-user-reachable web app (not a
static mockup) with a persistent backend, editable at runtime (all data) and in code
(the user owns the repo and can extend/restyle it later).

## Tech Stack

- **Frontend**: Vite + React + TypeScript + Tailwind CSS, `lucide-react` for icons.
  Fonts: Space Grotesk (headings/numbers), Inter (body), JetBrains Mono (price figures),
  loaded via Google Fonts.
- **Backend**: Node + Express, `better-sqlite3` for synchronous SQLite access,
  `express-session` with a SQLite-backed session store.
- **External data**: Alpha Vantage API (quotes + news/sentiment). Requires the user's
  own free API key (alphavantage.co), set as `ALPHA_VANTAGE_API_KEY` env var on the
  deployed server — the key used during this design/build session does not carry over.
- **Deployment**: Render, single Web Service. Express serves both `/api/*` routes and
  the built client (`client/dist`) — one process, one URL, no CORS. A persistent disk
  is mounted for the SQLite file so data survives redeploys.

## Repo layout

```
/client   — Vite React app
/server   — Express API + SQLite + background jobs
```

Root `npm run build` builds the client; root `npm start` runs the server, which
serves the client build in production.

## Auth

Minimal single-password gate — not a multi-user account system.

- `POST /api/login` checks the submitted password against `APP_PASSWORD` (env var,
  stored as a bcrypt hash).
- On success, sets an httpOnly session cookie (`express-session`, SQLite session
  store so sessions survive server restarts).
- All `/api/*` routes except `/api/login` require a valid session; the client shows
  a login screen when unauthenticated.

## Data model (SQLite)

| Table | Columns | Notes |
|---|---|---|
| `tickers` | id, symbol, sort_order | User-managed watchlist |
| `price_cache` | symbol, price, change_pct, updated_at | Written only by the background refresh job |
| `todos` | id, text, due_time, done, sort_order | Checkbox list with optional due time |
| `approvals` | id, title, description, status (pending/accepted/rejected), resolved_at | |
| `focus_areas` | id, name, percent | Seeded: Recruiting, Coursework, HQ Build, Content Ideas — percent user-editable |
| `projects` | id, name, status, next_step, last_updated | status: planning/scripting/rendering/review/published |
| `project_logs` | id, project_id, raw_text, created_at | History of quick-log entries |
| `news_cache` | id, headline, tag, url, fetched_at | Refreshed daily |
| `connectors` | name, is_live | Seeded: Market Data=true, News=true, Akari=false, Idea Council=false |
| `api_usage` | date, count | Tracks Alpha Vantage calls made today; enforces `MAX_DAILY_REQUESTS` |

## Key behaviors

- **Shared API budget**: a single `api_usage` table (date, count) tracks every
  Alpha Vantage call made that day (price + news + manual refresh, all draw from
  the same pool). A `MAX_DAILY_REQUESTS` env var (default 22, leaving a 3-request
  buffer under the ~25/day free-tier limit) is a hard ceiling enforced in one
  wrapper function that every Alpha Vantage call goes through — once hit, further
  calls are refused for the rest of the day (server keeps serving cached data; the
  UI shows "quota reached, resumes tomorrow").
- **Price refresh**: scheduled fetches happen only during market hours
  (9:30-16:00 ET, since prices don't move outside that window anyway), spaced out
  so `tickers_tracked × cycles_per_day` stays within the remaining budget after
  reserving 1 request/day for news. Cadence is recomputed at market open each day
  from the current ticker count — e.g. 5 tickers → 4 cycles/day (every ~2h), 2
  tickers → 7 cycles/day (hourly). This means adding more tickers automatically
  slows the refresh cadence rather than blowing the budget. A manual "refresh now"
  action is also available, gated by the same shared budget check. On fetch
  failure or exhausted budget, the last cached price is served with a "stale"
  indicator rather than erroring.
- **News**: fetched once daily via Alpha Vantage news/sentiment (reserved first out
  of the daily budget, before price-refresh cadence is computed). Selection priority:
  finance/market headlines first (topics: financial_markets, economy_macro,
  economy_monetary, earnings, ipo, mergers_and_acquisitions); a general/major-news
  item may be included only if clearly high-relevance. Capped at 3-5 bullets total,
  financial-first, each tagged macro/equity/jobs and color-coded. No flooding.
- **Market open/closed chip**: computed from current time in America/New_York vs.
  9:30–16:00 Mon–Fri. US market holidays are not accounted for in v1 (known
  simplification — chip may show "open" on a holiday).
- **Progress ring** (hero): `(completed todos + resolved approvals) / (total todos +
  total approvals) * 100`, computed live from current DB state.
- **Focus-area donuts**: percent is a direct user-editable field per area (not
  derived), persisted on edit.
- **Quick-log parser**: input of the form `"Project Name: update text"` is matched
  case-insensitively against existing project names. On match: updates that
  project's `next_step` and `last_updated`, and appends a row to `project_logs`.
  It does **not** infer or change `status` — status changes only via the manual
  dropdown, to keep the parser deterministic and avoid misclassification.
- **Metrics row**: tasks remaining today = open todos; approvals pending = count of
  pending approvals; active projects = count of projects not in `published` status;
  connectors live = count of `connectors` where `is_live = true`.

## Error handling

- External API failures (Alpha Vantage down, rate-limited, bad key) degrade
  gracefully: cached data continues to display with a visible "stale"/"unavailable"
  indicator rather than breaking the dashboard.
- All mutating API routes validate input server-side (e.g. status must be one of
  the five enum values, percent 0-100) and return 4xx with a message the client
  surfaces inline; no silent failures.

## Testing / verification plan

- **Backend**: integration tests against a temp/in-memory SQLite DB covering CRUD
  routes for tickers/todos/approvals/projects/focus-areas, and the quick-log
  parser's matching logic (exact match, case-insensitivity, no-match case).
- **Frontend**: manually driven in a real browser (not just unit tests) — add/remove
  a ticker, check off a todo, accept/reject an approval, edit a focus-area percent,
  submit a quick-log line, then reload the page and confirm every change persisted.
- **Responsiveness**: verify layout collapses to a single column below ~700px and
  fills full width on a desktop viewport (no large centered empty margins).

## Out of scope for v1

- Multi-user accounts / per-user data.
- US market holiday calendar.
- Automatic status inference from quick-log text.
- Real Akari / Idea Council integrations (placeholder links only).
