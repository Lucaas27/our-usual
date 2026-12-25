# A person approves the test server

Changes one part of "A test server goes first".

## Decision

- A pull request that changes the server waits for Lucas to approve it before it goes on the test server. Agents never approve it.
- Merging doesn't wait for that. A merge to `main` deploys both servers by itself, as before.
- The test server, the live server and the place data each have their own Cloudflare key, in their own GitHub environment. Only `main` can use the last two.
- No step that installs or builds has a key.

## Why

The code of a pull request runs before anyone has reviewed it. With one key for everything, a bad dependency or an edited workflow could have deleted the live database.

A key of its own isn't enough for the test server. Cloudflare can't limit a key to one database, a key that may change a server may connect it to any database, and the test server holds the same Apple keys as the live one.

## Rejected

- **A separate Cloudflare account for the test server.** The strongest wall, and nobody would need to approve anything. Cloudflare asks for a payment card before an account may store photos, and Lucas doesn't want another one.
- **No test server for pull requests.** Safe, but a mistake would first be seen after merging.
