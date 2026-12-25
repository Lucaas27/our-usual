# Someone suspended keeps their diary

## Decision

- We can suspend an account, ban it, or lift either, with a command in `server/safety/`. Nothing does it by itself.
- Someone suspended is apart from everybody, both ways, through the same rule as blocking (`areApart`). Their lists close to everyone else, as if they were "Only me".
- The server turns down every change they ask for with 403, except to their own diary, how and where they sign in, their answer to the rules, and leaving. What isn't on that short list in `signed-in.ts` is closed to them.
- Nothing is deleted. When it is lifted, all of it comes back as it is by then.
- When someone banned deletes their account, we keep a keyed hash of each way they signed in, so that it can't make a new one. For anyone else we keep nothing. Stopping someone never tells their phones to erase the diary: only deleting the account does.

## Why

The diary is the person's own, and often their only copy. An older app that couldn't save would try again for ever and stop receiving changes, so saving must go on working. The answer 403 is one that older apps show as "something went wrong", without trying again.

Both ways, because someone nobody can see mustn't go on reading the others.

A visit still names the lists it is in, and is filed in them while nobody can see it. Refusing that would leave the phone and the server disagreeing about where a visit is.

## Rejected

- **Signing them out.** It locks people out of their own diary.
- **Deleting what they shared.** A mistake couldn't be undone.
- **Suspending by itself after some number of reports.** A few people together could then silence anyone.
