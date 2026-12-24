# A list is a choice from the diary, and the server decides who sees it

## Decision

- The diary stays private and whole. A list holds only a choice of visits and places to try from its people's diaries. One visit can be in several lists.
- Lists live on the server, and need an account. The phone keeps the last answer to show without signal.
- Which lists a visit is in is saved with the visit itself, so it works without signal and reaches the server the same way as everything else.
- Nothing is ticked for anyone, except the list they started from. A place to try that becomes a visit leaves its lists, because a visit shows far more than a place.
- A visit keeps the ID of a list that the phone can't show, because it may only not have heard of that list yet. The server passes over lists the person isn't in.
- Someone else signing in on a phone that still holds a diary takes its visits, but not which lists they were in.
- Prices and the names of who was there never leave the server for anyone but their owner. Nor does a note, unless its author shares it, one visit at a time. The server takes them out. The phone isn't trusted to hide them.
- Every note starts private, including those written before they could be shared. A visit that leaves its lists stops sharing its note. An app too old to know the choice makes the note private again when it changes the visit.
- One rule in `server/src/lists.ts`, `mayOpen`, decides who can open a list. Everything that reads from a list must use it.
- Someone who may not see a list gets the same answer as for one that doesn't exist.
- People join by a link that lets one person in, once, within 14 days. Only a hash of its code is stored. Afterwards, people who share a list can be asked straight into another.
- A list has room for ten people, counting its owner and those who haven't answered yet.

## Why

Sharing the whole diary would make people careful about what they write in it. Choosing by visit keeps it honest, and one meal can be shared with two groups without logging it twice.

## Rejected

- **One list for each visit.** Simpler, but sharing a meal with two groups would mean logging it twice.
- **Finding people by contacts, email or name.** We don't store emails or phone numbers, and being findable is a choice nobody made.
- **One link for the whole group.** Anyone it was forwarded to could get in.
