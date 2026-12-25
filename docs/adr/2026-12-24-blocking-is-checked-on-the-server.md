# Blocking is checked on the server, both ways

## Decision

- `areApart` in `server/src/safety.ts` is part of every query that shows one person something of another's. The phone never receives what it should hide.
- One block hides both people from each other. They leave each other's lists for good. In someone else's list both stay, without seeing each other.
- A report keeps a copy of the words as they were, taken from the database and not from the phone. Until we have looked, it also keeps what others could see of a visit, and copies of its photos. What was reported disappears only for whoever reported it.
- In public lists, strong words are softened when they are read, and never turned down. The diary keeps what was typed.

## Why

Hiding on the phone would leave it all readable to anyone who looks at what the server sends, and older apps wouldn't hide anything. Softening on the way out lets the list of words improve later, and works for older apps too. Apple's guideline 1.2 asks for filtering, reporting and blocking.

## Rejected

- **Turning down a message with a strong word.** The owner didn't want it, and places and dishes have names that only look rude.
- **Removing one of the two from someone else's list.** That would let anyone push people out of a list they don't own.
