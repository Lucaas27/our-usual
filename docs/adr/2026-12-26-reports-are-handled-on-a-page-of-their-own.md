# Reports are handled on a page of their own

## Decision

- The owner handles reports on a private page at `https://reports.tastediary.lucasgomes.dev`, opened from the link in the email. The commands in `server/safety/` stay, for when the page or its sign-in is down.
- The page is part of the live server, not a server of its own. It answers only at that one name, and nothing of the app answers there. On `workers.dev`, on the app's own address and on the test server, there is no such page.
- Cloudflare Access asks who it is before anything reaches the server. The server then checks Access's signed note again on each request: the signature against the team's keys, the team, the app it was made for, the times, and the one email address that may come in. A note older than 24 hours doesn't count, whatever Access allows.
- The name, the team, the app and the email address are four secrets, set by hand on the live server only. If one is missing or looks wrong, the server answers 404, as for any address it doesn't know. So it does for anyone who isn't the owner. There is no way round this for tests or for the test server.
- An action needs a `POST` from the page itself. The server checks where it comes from, and a seal made from the owner's own note and from all that the owner was shown. If any of that changed in the meantime, it asks again.
- The page has no scripts. Browsers are told to run none, to keep nothing and to put it in no frame.
- What each action does and says is written once, in `server/src/safety-actions.ts`, for the page and the commands alike.
- A photo shows only after a tap. If a child may be in danger, or something of that person's is held, no photo of theirs can be opened on the page at all, whichever report it came with.
- We write down each action, when, and on which report, in `safety_log`. Never what was reported, or whose it was. It goes after a year, or with the account if that is sooner.

## Why

Reports arrive while the owner has only a phone, and one that a child may be in danger can't wait for a computer.

A name of its own means that Access covers all of it, with no path to forget. Browsers also treat it as another site than the public pages, so a fault in one of those can't reach it. If the name were ever attached without Access, the server would still turn everyone down.

A year is how long someone may still ask why something was done, and as long as what we keep for the authorities. It goes with the account because the privacy page promises that nothing else stays.

## Rejected

- **A path on the app's own address.** Access would have to cover exactly the right paths. It would share a site with public pages, and with `workers.dev`, which Access doesn't cover.
- **A server of its own, with the same database.** Its code would be further from the public. But the public server can change the same database anyway, so little is gained. It would need another deploy, another key that may change the live database, and care that the two are never at different versions. Look at this again if someone else ever helps with reports.
- **Trusting Access alone.** One wrong setting would open everything.
- **A password of our own.** One more thing to leak, and worse than the sign-in Access has.
- **A setting in `cloudflare.config.ts`.** A deploy fails when a secret named there isn't set, and the email address can't be in public code.

## The cost

- The name appears in public lists of certificates. Whoever opens it sees Cloudflare's sign-in page, and nothing of ours.
- Cloudflare keeps the addresses asked for on our domain for up to 31 days. Here they hold only the random ID of a report and the name of an action.
