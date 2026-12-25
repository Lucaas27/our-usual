# A test server goes first

Replaces "One live server for now".

## Decision

- There are two servers from the same code: `tastediary` is live, and `tastediary-staging` is for testing. Each has its own database and its own private photo bucket.
- Both read the same UK places, which are public and which neither can lose.
- A pull request that changes the server is put on the test server once its checks pass, so it can be tried before merging. The latest one wins.
- If a pull request with a database step is dropped, or the step is edited, the test database is emptied and its steps are run again.
- A push to `main` deploys the test server first. The live one follows only if the test one answers that it is healthy.
- On either server, a new version that isn't healthy within about a minute is replaced by the one before it, and the deploy fails.
- The app uses the test server in development and the live one in TestFlight builds. The build stops if it finds the test address inside.
- The test server holds made-up data only, and may be emptied at any time.

## Why

Accounts put people's visits and photos on the server, so a mistake there can now lose or show something private. New database steps need somewhere to go wrong first.

## Rejected

- **A copy of the live data for testing.** It would be realistic, but it puts private notes and photos in a second, less careful place.
- **A new server for every pull request.** Useful for a team. Here it is more names, keys and databases to clean up.
