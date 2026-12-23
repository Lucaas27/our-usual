# Place data comes from our own copy of Overture Maps

## Decision

- We keep our own copy of Overture's food and drink places. The Food Standards Agency's hygiene register may fill gaps.
- We start with Greater Manchester, then add the rest of the UK.
- People can always add a missing place by hand.
- OpenStreetMap is used for the map only, not as a source of places.

## Why

The app must not depend on a provider that can cut it off or forbid earning money. Overture had the best cover of the open sources we tested. The results are in `docs/place-data.md`.

## Rejected

- **Google Places.** Its rules don't allow keeping names and addresses, and it costs money as use grows.
- **OpenStreetMap's place data.** Share-alike rules would apply to our copy.
- **The hygiene register alone.** It misses too many places, especially in rural areas.
