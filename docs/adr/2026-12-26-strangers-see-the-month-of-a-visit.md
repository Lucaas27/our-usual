# People outside a public list see the month of a visit, not the day

## Decision

- Someone looking at a public list from outside sees "December 2026". The people in the list still see the day.
- The server takes the day out, in `forOutsiders` in `server/src/public-lists.ts`. The phone isn't trusted to hide it.
- It also leaves out when a visit was added and when each reaction came, because most are added that same day. Lists and photos that are otherwise equal go in order of the month they were added, then of their random IDs. Visits in one month come in the order of their IDs.
- A comment keeps its time. Whoever wrote it said it in public, and it says when they wrote, not when anyone went.
- The server sends the first of the month, as a whole date. Versions of the app up to 1.26 leave out a visit without one. Newer ones keep only the month, and never say "today" or "yesterday" about it.
- A report still keeps the exact day, for us.
- Joining or leaving a list changes which of the two addresses someone may ask, so nothing has to be remembered. The phone never keeps a public list, and forgets a list it left.

## Why

Places with days show someone's habits: where they are every Friday. People from 13 use the app, and anyone with an account can look.

## What remains

Someone who looks at a list every day can notice when a visit appears, and the first comment on one shows that it was there by then.

## Rejected

- **Sending only the month.** Every public list would look empty on the versions that people have now.
- **Any other day of the month.** A made-up day looks true, and a late one can be in the future.
- **Hiding comment times.** A conversation is hard to follow without them.
- **Showing new visits only after a delay.** It would hide more, but people would think that sharing had failed. It can be added later.
