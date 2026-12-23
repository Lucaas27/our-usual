# A place is in one tab at a time

## Decision

- A place is either in "Been" or in "Want to try", never both. Both tabs share one set of places, so a place appears once. Two branches of a chain are two places.
- Logging a visit moves the place to "Been" in the same step as saving the visit. Its "want to try" note goes.
- A place with visits can't go back to "Want to try". The owner took that button out of the spec on 23 December 2026.

## Why

Each tab answers one question: where was good, or where next. Moving a visited place back would either hide its visits and score, which looks like losing them, or show it in both tabs, which isn't a move.

## Rejected

- **Two separate lists of places.** The same place could end up in both, and its history would start again.
- **Deleting the visits when a place moves back.** A person's own record is the heart of the app.
