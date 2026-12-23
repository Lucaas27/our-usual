# Visits are saved on the phone first

## Decision

Logging a visit writes to a database on the phone and is finished at that point. When accounts arrive, the phone sends its visits to the server afterwards. Nothing a person logs may wait for a signal.

Until then, visits live only on that phone and in any copy its owner saves. Deleting the app deletes them.

## Why

People log visits in basements and busy restaurants, where signal is poor, and the promise is under 20 seconds. It also makes the app useful before anyone has an account.

## Rejected

- **Save to the server, and keep a copy when that fails.** Saving would work in two different ways, and the rarely used one would be the one that breaks.
- **A simple saved file instead of a database.** Sorting, filtering and sending only what's new all get harder as the list grows.
