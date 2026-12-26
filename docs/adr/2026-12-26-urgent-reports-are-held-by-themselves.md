# Urgent reports are held by themselves for a few days

## Decision

- When someone reports that a child may be in danger, the server at once keeps a copy of what was reported and the account's details: its name, sign-ins, devices and own photo. The copy stays even if the account is deleted.
- It goes by itself within 7 days. Only a person can keep it for longer, with `hold`, which also adds the two weeks before.
- Each report has a copy of its own, for its own 7 days. The same person reporting the same thing again adds nothing.
- `sent` holds a report by hand first, if nobody did.
- If holding fails, the report still arrives, and the email says that it isn't held.

## Why

Whoever is reported could delete their account before we look. A person has to decide before anything is kept for a year, and that takes some days.

Anyone can send such a report, also a false one. So the copy is small and short, and holds nothing else the person did.

## Rejected

- **Holding the two weeks before as well.** A false report would then keep far more than what it is about.
- **One copy for several reports of the same thing.** Its author can change the thing between two reports, so each has to show what was there.
- **Refusing `sent` until `hold` was typed.** Forgetting the second step would lose what the law asks us to keep.
- **A column for the kind of hold.** How long it lasts says it already.

## The cost

- At most 20 photos are copied by themselves. The app never puts more than 6 in a visit, and `hold` takes the rest.
- What is held by itself also stays if the report is closed at once, until its days are over or someone types `release`.
