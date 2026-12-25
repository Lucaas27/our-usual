# The database is copied every night

## Decision

- Every night the live database is copied to a bucket of its own, where nothing can be changed or deleted for 28 days. Copies go after 29 days.
- A copy counts only once it has been loaded, checked, saved and read back.
- Deleted photos stay deleted at once. The owner decided this on 25 December 2026.
- To undo a mistake, go back to a restore point saved before it. Each deploy prints one.

## Why

Cloudflare keeps the database's history by itself, for 7 days on the free plan. We tried it on the test database. Going back to a saved restore point took two seconds and was exact. Going back to a time landed on an earlier point, both times, and lost what had been saved just before the mistake. A copy from last night is a known state.

## Rejected

- **Copying from the server itself.** It would need the key, on the machine that strangers talk to.
- **A copy outside Cloudflare.** It would cover losing the account, but it is another company holding diaries. It can still be added.
- **Keeping deleted photos for a while.** It would protect against our own mistakes, but people expect a deleted photo to be gone.
