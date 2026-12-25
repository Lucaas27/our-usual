# The account is the backup

Replaces the rule in "Visits are saved on the phone first" that visits live only on the phone. Saving on the phone first stays. Also replaces "A saved copy is one zip, and restoring it only adds".

## Decision

- Everything a signed-in person logs is copied to their account by itself, and comes back when they sign in on another phone.
- The phone keeps a list of what it still has to send. Nothing leaves that list until the server has confirmed it.
- When two phones change the same visit, the latest change is kept whole. A phone whose clock is far ahead counts as changing it now. A deleted visit is remembered as deleted, so another phone can't bring it back.
- The first time a phone signs in, its visits are added to the account. Nothing on either side is removed.
- The names of who someone was with are copied too, and only they can see them. The owner agreed to this on 24 December 2026.
- Photos are private files. The server checks who is asking for every one.
- There is no backup to save by hand. It went on 24 December 2026, once the owner's own diary had come back from a real sign-in. The app can't read copies saved before that. Someone without an account keeps their diary only on that phone, and the profile says so. "Download my diary" is a copy to keep and can't be restored: see "A download is a copy to keep, not a backup".
- The phone's database still has `in_copy` and `last_copy`, unused. Taking them out would change every saved diary for nothing.

## Why

A copy that people must remember to make is missing on the day they need it. The owner asked for restoring to come from the account instead of a file.

## Rejected

- **iCloud.** No server to look after, but it can't share lists between people and ties the diary to Apple.
- **Asking which version to keep.** It is a hard question to answer in a restaurant, about something that will rarely happen.
