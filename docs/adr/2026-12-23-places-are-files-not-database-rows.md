# UK places are read-only files, not database rows

## Decision

- The public list of places is kept as small read-only files, one per map square. The phone downloads the ones it needs and searches them itself.
- Everything private stays in the database or in private photo storage, behind our server.
- A visit keeps its own copy of the place's name, address and location.

## Why

The list is public, the same for everyone and replaced monthly, so it needs no access checks. Loading the whole UK into the free database would take days, and busy place searches could use up the daily limit people need for saving visits.

## Rejected

- **Places in the database.** It costs money or days to load, and shares its limits with private data. It would allow searching the whole UK by name, which the first version doesn't need.
- **One big file on the phone.** Slower to start, and wasteful to replace every month.
