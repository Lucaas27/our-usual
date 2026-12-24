# The account is the backup

Replaces the rule in "Visits are saved on the phone first" that visits live only on the phone. Saving on the phone first stays.

## Decision

- Everything a signed-in person logs is copied to their account by itself, and comes back when they sign in on another phone.
- The phone keeps a list of what it still has to send. Nothing leaves that list until the server has confirmed it.
- When two phones change the same visit, the latest change is kept whole. A deleted visit is remembered as deleted, so another phone can't bring it back.
- The first time a phone signs in, its visits are added to the account. Nothing on either side is removed.
- The names of who someone was with are copied too, and only they can see them. The owner agreed to this on 24 December 2026.
- Photos are private files. The server checks who is asking for every one.
- "Save a copy" stays until a second phone has brought everything back from an account, then goes.

## Why

A copy that people must remember to make is missing on the day they need it. The owner asked for restoring to come from the account instead of a file.

## Rejected

- **iCloud.** No server to look after, but it can't share lists between people and ties the diary to Apple.
- **Asking which version to keep.** It is a hard question to answer in a restaurant, about something that will rarely happen.
