# An account has a size

## Decision

- An account holds at most 10,000 visits and places to try, 5,000 photos and 20 MB of text. One person has at most 500 of them in one list. An account may also write only so much in a day. The numbers are in `server/src/account-limits.ts`.
- A full account can still read, change and delete. Only what would make it larger is refused.
- When there is no room for photos, the visit is still saved without its new ones.
- The server saves what fits, and answers 413 with `account_full` and the ones it refused.
- Database triggers keep each account's totals, so checking a limit reads one row.

## Why

One account could fill the database, or use up the day's writes, and then saving stops for everyone. Nobody should meet these limits by hand: three visits a day reach the first after nine years.

Versions of the app from before this treat 413 as "leave this one and carry on". They lose nothing and still fetch changes. Any other refusal would stop them from fetching.

## Rejected

- **Counting the rows each time.** A large account would read thousands of rows for each save.
- **Refusing the whole batch.** The phone would have to send every change by itself to find out which ones fit.
- **Selling more room.** The people with the most in the app would lose their backup unless they paid.
