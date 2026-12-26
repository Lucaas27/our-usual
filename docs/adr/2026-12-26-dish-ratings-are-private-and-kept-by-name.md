# Dish ratings are private, and kept by the dish's name

## Decision

- A visit in an account has a new field, `dishRatings`: a list of a dish's name and `loved`, `ok` or `not-again`. The list of dishes stays as it was, only names.
- Only the person who wrote them gets them. They are in no shared list, public page, dish idea or report. `server/test/dish-ratings.test.ts` asks every address as someone else, also those added later.
- The app always sends the field, and an empty list when there are none. If a change leaves it out, the server keeps the ratings it has.
- A rating for a dish that isn't on the visit any more means nothing, and goes with the next change.
- "Would I go back?" is gone from every screen, from the download and from what others get. The answers already given stay where they are, on the server and on phones, and the app passes them on as they came. Deleting them is a separate choice for the owner.

## Why

Apps up to 1.26.2 know dishes as names. They would refuse a visit whose dishes were anything else.

Apps from before 1.24 drop a field they don't know, and later ones can change a visit before they have fetched its ratings. Without the server's help, fixing a price on an old phone would silently delete every rating of that visit.

A name still fits after an older app adds, removes or moves a dish. A position would then point at another dish.

## Rejected

- **A rating by the dish's position.** See above.
- **A table for ratings on the server.** The server reads almost nothing of a visit, and a second record could go out of step with it. It would also need its own deletion.
- **Deleting the old answers now.** It can't be undone, and older apps would send them back.

## The cost

- The same dish twice on one visit has one rating.
- Renaming a dish in an older app loses its rating.
- The server now knows one more field by name, and has to keep doing so until no app leaves it out.
