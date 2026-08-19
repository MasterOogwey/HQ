# Privacy Policy — HQ

HQ is a personal, single-user dashboard application. It is not a commercial
product, is not offered to the public, and is used only by its owner.

## What data HQ accesses

When you connect Google Calendar, HQ requests read/write access to your
primary Google Calendar (`https://www.googleapis.com/auth/calendar`) so it
can:

- Display today's events inside the dashboard.
- Create new events on your calendar when you add them from HQ.

HQ does not read, modify, or delete any calendar other than your primary
calendar, and does not access any other Google data (Gmail, Drive, Contacts,
etc.).

## How data is stored

- Your Google OAuth access token and refresh token are stored in HQ's own
  private database, on infrastructure the owner controls. They are never sent
  anywhere other than Google's own token and Calendar API endpoints.
- Calendar events themselves are never stored by HQ — they are fetched live
  from Google on each page load and discarded after being displayed.

## Data sharing

HQ does not share, sell, or transmit any calendar data to any third party. No
analytics, advertising, or tracking services are used.

## Revoking access

You can revoke HQ's access to your Google Calendar at any time from your
Google Account's [Third-party apps & services](https://myaccount.google.com/permissions)
settings.

## Contact

This is a personal project with a single owner/user; there is no separate
support channel.
