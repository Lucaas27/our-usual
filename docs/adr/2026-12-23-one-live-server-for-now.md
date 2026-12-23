# One live server for now

## Decision

There is one server and one database. A push to `main` deploys them once every check passes. There is no separate test server.

Add one before anyone outside the owner's household keeps their visits in the app.

## Why

Nobody has data to lose yet, and tests already run against a local copy of the database. A second server would mean a second set of keys, data and settings to keep in step.

## Rejected

- **A test server from day one.** It protects real people's data, and there isn't any yet.
- **Deploying by hand.** It is easy to forget, and what's live drifts from what's in `main`.
