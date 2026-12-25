# Each deploy has its own key

## Decision

- The test server, the live server and the place data each have their own Cloudflare key, in their own GitHub environment. Only `main` can use the last two.
- No step that installs or builds has a key.
- The test server has its own Apple keys, for signing in and for notifications.
- A pull request that changes the server still goes on the test server by itself, as "A test server goes first" says.

## Why

One key used to do everything, and every branch could use it. Now a branch can't get the key that changes the live server, and a stolen key can be replaced without stopping the others.

The test server runs a pull request before anyone has read it, so whatever that server holds could leak. Its Apple keys can be replaced without touching the live ones.

Cloudflare can't limit a key to one database. So the test server's key is not a complete wall around the live data. Who may push a branch here, and which packages we install, still matter.

## Rejected

- **A separate Cloudflare account for the test server.** The strongest wall, but Cloudflare asks for a payment card before an account may store photos, and Lucas doesn't want to add one.
- **A person approves each pull request before it reaches the test server.** Safer, but Lucas wants to try changes there without an extra step.
