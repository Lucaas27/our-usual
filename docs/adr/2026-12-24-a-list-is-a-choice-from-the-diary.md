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
- What a list's owner takes out stays out of that list for good, whatever its author or the owner does later. The comments and reactions about it are deleted. Its row in `list_entries` stays to keep it out, also when its author leaves. Taking a visit out after a report uses the same mark.
- One rule in `server/src/lists.ts`, `mayOpen`, decides who is in a list. Everything for its people must use it.
- While a list is "Only me", it is paused for everyone. Its owner sees only what they put in it themselves, and what was said about that. The others stay in it, but their phones no longer name it, and nothing of theirs shows or counts anywhere (`isPaused` in `server/src/lists.ts`). It all comes back if the list is shared again, and then they can leave it as before.
- Anyone else reads a public list only through `server/src/public-lists.ts`, which has one rule of its own, `isShown`. It shows visits and what was said about them in public, and no places to try.
- Anyone signed in can comment on and react to what they see in a public list. Only its owner and the people they invite can add visits. The server marks each comment and reaction with whether the list was public at that moment, and what was said in private stays between the people in the list.
- When a list stops being public, the comments and reactions of people who aren't in it are hidden from everyone, and come back if it is public again. They could no longer open it to take their words back.
- "Interested" on a place to try means "I'd go", so it is no reaction: only people in the list say it or see it, also while the list is public. Adding a place doesn't say it for its author.
- Making a list public shows only its owner. Everyone else in it is hidden, with what they say there, until they agree, and making it private forgets their answers. An app too old to ask leaves them hidden.
- Someone who joins a list that is already public shows at once, but only if their app told them so before they joined. Older apps promised to ask first, so the phone says which it was.
- Looking at public lists needs an account, and the phone sends the middle of the town someone chose, not where they are.
- Someone who may not see a list gets the same answer as for one that doesn't exist.
- People join by a link that lets one person in, once, within 14 days. Only a hash of its code is stored. The owner can stop every unused link of a list at once. They also stop, for good, when the list becomes "Only me" and when its owner removes someone. Afterwards, people who share a list can be asked straight into another.
- A list has room for ten people, counting its owner and those who haven't answered yet.

## Why

Sharing the whole diary would make people careful about what they write in it. Choosing by visit keeps it honest, and one meal can be shared with two groups without logging it twice.

## Rejected

- **Showing everyone's visits once the owner makes a list public.** People joined a list for a few friends, and one of them shouldn't decide for the rest.
- **A web page for each public list.** The owner wanted lists to be found by town inside the app instead.
- **One list for each visit.** Simpler, but sharing a meal with two groups would mean logging it twice.
- **Finding people by contacts, email or name.** We don't store emails or phone numbers, and being findable is a choice nobody made.
- **Letting the owner go on seeing everyone's visits in a list that is "Only me".** The others would think the sharing had ended, while one person kept reading what they wrote.
- **Telling members that a list is paused.** Nobody can see their visits in it, so there is nothing for them to act on until it is shared again.
- **Letting the owner put back what they took out.** It would need a place to see it and a second, stronger mark for what we take out after a report. Its author can log the visit again.
- **One link for the whole group.** Anyone it was forwarded to could get in.
