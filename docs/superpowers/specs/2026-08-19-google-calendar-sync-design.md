# HQ — Google Calendar Sync — Design Spec

Date: 2026-08-19

## Purpose

Replace the manual, static To-Do list's implicit "calendar" framing with a real
sync to the user's own Google Calendar: today's events pulled live into HQ, and
events created in HQ written back to the real calendar. This is a separate
integration from any Claude-side Google Calendar connector — HQ needs its own
OAuth connection to Google, independent of the assistant session.

Bundled into the same pass: local to-do items (the existing checkbox list) reset
daily instead of accumulating forever, since they're meant to be a daily working
list, not a permanent backlog.

## Scope decisions (confirmed with user)

- **Read + write from day one** — not staged as read-only first. HQ both displays
  today's events and can create new ones that show up on the real calendar.
- **Primary calendar only** — no calendar picker in v1. Reads/writes target the
  user's primary Google Calendar.
- **Google Cloud project published to Production** (not left in Testing) to avoid
  Google's hard 7-day refresh-token expiry for unverified apps in Testing mode.
  Calendar access is a "sensitive" scope, not a "restricted" one, so Production
  publishing does not require Google's formal verification review — the only
  user-facing consequence is a one-time "Google hasn't verified this app" click-
  through screen during the first consent, which is fine since the account owner
  is the only person who will ever authorize it.
- **Redirect URI must work in both environments** — local dev (`localhost:3000`)
  and the deployed Render service. Handled via an env var rather than a hardcoded
  URL (see below), with both URIs registered on the same Google OAuth client.

## Google Cloud setup (user's own steps, one-time)

This happens in the user's Google account and cannot be done by Claude — it
requires interactive browser login and consent to Google's own terms.

1. Go to [console.cloud.google.com](https://console.cloud.google.com), create a
   new project (e.g. "HQ Dashboard").
2. **APIs & Services → Library** — search "Google Calendar API", click **Enable**.
3. **APIs & Services → OAuth consent screen**:
   - User type: **External**.
   - App name: "HQ" (or anything — only the owner will ever see it).
   - Support email + developer contact: the owner's own email.
   - Scopes: add `https://www.googleapis.com/auth/calendar`.
   - Test users: not needed once published (see step 5), but add the owner's
     email here anyway so consent works immediately during setup.
4. **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**.
   - Authorized redirect URIs — add **both**:
     - `http://localhost:3000/api/calendar/callback`
     - `https://<your-render-service>.onrender.com/api/calendar/callback`
       (the exact hostname Render assigns after the first deploy — this can be
       added/edited later once that URL is known; local dev works immediately
       without it).
   - Save. Copy the **Client ID** and **Client Secret**.
5. Back on the **OAuth consent screen** page, click **Publish App** to move
   status from "Testing" to "In production". Google will show a warning that
   the app is unverified — accept it. (This is the step that avoids the 7-day
   refresh-token expiry; verification review is not required for this scope.)
6. Add to `.env` (local) and to the Render service's environment variables
   (production):
   ```
   GOOGLE_CLIENT_ID=<client id from step 4>
   GOOGLE_CLIENT_SECRET=<client secret from step 4>
   GOOGLE_REDIRECT_URI=http://localhost:3000/api/calendar/callback   # local
   # GOOGLE_REDIRECT_URI=https://<your-render-service>.onrender.com/api/calendar/callback   # prod
   ```
   The server always builds the Google auth URL and the token-exchange request
   from `GOOGLE_REDIRECT_URI`, so each environment just points at its own URL —
   no code branching, no hardcoded hostnames. `render.yaml` adds these three as
   `sync: false` entries (set manually in the Render dashboard), matching how
   `APP_PASSWORD_HASH` and `ALPHA_VANTAGE_API_KEY` are already handled.

## Auth flow

1. User clicks **Connect Google Calendar** (shown in the To-Do/Calendar card
   when not yet connected).
2. `GET /api/calendar/auth` (behind `requireAuth`, same as every other route)
   redirects to Google's consent screen:
   `https://accounts.google.com/o/oauth2/v2/auth` with `client_id`,
   `redirect_uri=GOOGLE_REDIRECT_URI`, `response_type=code`,
   `scope=https://www.googleapis.com/auth/calendar`, `access_type=offline`,
   `prompt=consent` (the last two together guarantee a refresh token is issued
   even on repeat authorizations).
3. Google redirects to `GET /api/calendar/callback?code=...`. The server
   exchanges the code for an access token + refresh token
   (`POST https://oauth2.googleapis.com/token`) and stores both, plus the
   access token's expiry, in a new `calendar_tokens` table.
4. Every subsequent Calendar API call first checks whether the stored access
   token is expired; if so, it's refreshed transparently using the stored
   refresh token before the real request goes out. This mirrors the existing
   `canMakeRequest`/`recordRequest` pattern in `alphaVantage.js` — a small
   wrapper every calendar call goes through, not scattered inline logic.

## Data model

New table:

| Table | Columns | Notes |
|---|---|---|
| `calendar_tokens` | id (always 1), access_token, refresh_token, expires_at | Single row — this is a single-user app, no per-user keying needed |

`todos` gets one new column:

| Table | New column | Notes |
|---|---|---|
| `todos` | `created_date` (TEXT, `YYYY-MM-DD`) | Set on insert; used for the daily reset |

Calendar **events** are never stored locally — always fetched live from Google
on each page load, so HQ can never show a stale or out-of-sync event list.

## API surface

- `GET /api/calendar/auth` — starts the OAuth flow (redirect).
- `GET /api/calendar/callback` — completes it, stores tokens, redirects back to
  the app.
- `GET /api/calendar/status` — `{ connected: boolean }`, so the frontend knows
  whether to show "Connect" or the live event list.
- `GET /api/calendar/events?today=YYYY-MM-DD` — events from the primary
  calendar on the given date (`timeMin`/`timeMax` set to that date's midnight-
  to-midnight in the server's configured offset), mapped to
  `{ id, title, start, end, htmlLink }`. Takes `today` the same way and for the
  same reason as `/api/todos` (see Daily todo reset) — the client's local date,
  not the server's.
- `POST /api/calendar/events` — `{ title, start, end }` → creates the event via
  Google's `events.insert`, returns the created event.

## Frontend changes

`TodoList.tsx` (already titled "To-Do / Calendar") gains a second section below
the existing checkbox list:

- Not connected: a single **Connect Google Calendar** button linking to
  `/api/calendar/auth`.
- Connected: **Today's Events**, a compact list of `{time} — {title}` pulled
  from `GET /api/calendar/events`, plus a small inline form (title + start
  time + end time) that posts to `/api/calendar/events` and refetches on
  success.

Local todos and calendar events stay visually and structurally separate — a
todo is a checkbox item with no time range; a calendar event has a fixed
start/end and lives on the real calendar. Merging them into one unified list
would lose that distinction for no real benefit.

## Daily todo reset

The server's own local date is not a safe source of "today" — Render runs
servers in UTC, which would reset the list at the wrong wall-clock time
relative to the user's actual day. Instead the **client** determines "today" in
its own timezone and tells the server:

- `GET /api/todos?today=YYYY-MM-DD` — the client always sends its own
  `new Date().toLocaleDateString('en-CA')` (or equivalent) as `today`. The
  server deletes any row where `created_date` is not that value, then returns
  what's left. Checked lazily on read rather than via a cron job — simplest
  correct behavior for a single-user app that isn't always running, and
  matches the pattern of the rest of the app (no existing job touches todos).
- `POST /api/todos` — the client sends `today` the same way; the server sets
  `created_date` to that value on insert (not a server-computed date), so a
  todo added right before local midnight is never immediately reset on the
  next load.

## Error handling

- Token refresh failure (revoked access, expired refresh token) → `/api/calendar/*`
  routes return `{ error: 'reconnect_required' }` with 401; the frontend falls
  back to the "Connect Google Calendar" button, same as the never-connected
  state.
- Google API errors (rate limit, network failure) on `GET /events` → frontend
  shows "Couldn't load today's events" rather than an empty list, so it's not
  confused with "no events today."

## Out of scope for this pass

- Calendar picker (multiple calendars) — primary only.
- Editing or deleting events from HQ — only create + read.
- Recurring event creation — single events only.
- Real-time sync (webhooks/push notifications from Google) — HQ polls on page
  load only.
