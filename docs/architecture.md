# Architecture

How TasteDiary works today. The [decisions](adr/) explain why, and the [spec](spec.md) says what comes next.

```mermaid
flowchart LR
  overture[Overture Maps] -->|monthly| job[place-data job on GitHub]
  job -->|a new version| bucket[(R2 bucket: places)]
  bucket --> server[Server on Cloudflare]
  server -->|map squares near you| app[iPhone app]
  tiles[OpenFreeMap] -->|map| app
  app --> phone[(Visits and photos, on the phone)]
  app <-->|if you sign in| server
```

## The three parts

- **The app** does nearly all the work. It saves visits, searches places and draws the map.
- **The server** hands out place files and looks after accounts. Its D1 database holds people, how they sign in, which phones are signed in, each person's diary, with one row for each visit or place to try, and lists with who is in them. Photos are in a private bucket.
- **The place-data job** turns Overture's data into small files, once a month.

Each is its own npm project, and so is `release/`, which works out the app's version. The app and the job share one file, `app/src/squares.ts`, which defines the map squares and the layout of a place file.

## The two addresses

The live server answers at `tastediary.lucasgomes.dev` and at a `workers.dev` address. The app uses the first for everything except the files of UK places, because Cloudflare records what is asked for there. Versions up to 1.24 use the second for everything. `app/src/server.ts` names both, and `server/src/own-address.ts` refuses what may not be recorded. See [our own address](our-own-address.md).

## What the phone keeps

| What | Where | If it's lost |
|---|---|---|
| Places, visits and "want to try" | `tastediary.db`, in SQLite | Comes back from the account. Without one, it's gone. |
| Photos | Files in the app's `photos` folder. The database holds their names. | Comes back the same way |
| Your session key, name and how you sign in | The phone's keychain | Sign in again |
| The photo of you | A file in the app's `profile` folder | Downloaded again |
| UK places near you | `uk-places.db`, in the cache folder | Downloaded again |

## What opens by itself

When the app starts it may have several things to say: this version is too old, the rules have to be accepted, the account was suspended, something went wrong last time, or a visit was left half-written. `app/src/ui/start-questions.ts` shows them in that order, one at a time, and never over a form someone is in, except for the first. Add anything new that opens by itself there.

Something shared from another app opens before all of these, because the person is waiting for it. The rest wait until that screen closes.

## When something breaks

- **A screen that can't be drawn** says so in its own place, with a way to try again. The menu and the other screens stay. The root layout sets this for every screen, in `app/src/app/_layout.tsx`.
- **The next start** offers to send us what went wrong, through the form in Settings. `app/src/last-error.ts` keeps only the kind of error, the versions and where in the code it was. It never keeps the error's own words, which could name a place or a person. Nothing is sent without a yes.
- **A diary that can't be opened** is left exactly as it is, and never deleted or made again. `app/src/db.ts` keeps the reason, and the app shows only a page to try again or write to us.
- **The copy of UK places** is thrown away and made again if it can't be opened.
- **A saved account that doesn't look like one** counts as signed out.

## Signing in

1. The app asks the server for a one-time code, then opens Apple's or Google's own sign-in with it.
2. Apple or Google returns a signed token with the code inside. The app sends it to the server, which checks it and returns a session key.
3. Every later request about the account carries that key. If the server no longer knows it, the app signs out.
4. If the phone holds a diary from another account, the app asks before it adds it to this one.

Settings lists the devices that are signed in (`/me/devices`), by model and the day each was last used, and can sign out one or all of the others. They keep the diary already on them. The app sends its model in a `Device-Model` header, so a device with an older version is listed as unknown. A phone that isn't used for a year is signed out, and the server forgets it, with its address for notifications, at the next sign-in by anyone.

The code is in `app/src/sign-in.ts` and `app/src/account.ts`, and in `server/src/accounts.ts`. Google opens in the phone's secure browser sheet through `expo-auth-session`, because the usual Google library charges for one-time codes.

## Logging a visit

1. The app finds the map square you're in, or the one you chose on the map, and the eight around it. It downloads any it doesn't have.
2. The search runs on the phone, so what you type is never sent.
3. Photos are remade as small copies without location or camera details.
4. The visit, the place's details and the photos are saved together, or not at all.

Closing a form with something in it asks first. A new visit is also kept as a draft while it is being written, in `app/src/draft.ts`, because iOS can end the app at any time. The next start offers it, and its photos stay until it is saved or thrown away. There is only ever one. Changes to a saved visit and new places to try aren't kept that way.

## Saving a place from another app

1. TasteDiary's part in the iPhone's share sheet leaves the text or link where only the app can read it, then opens the app. `expo-sharing` makes that part, and `app/plugins/share-from-other-apps.js` sets it up.
2. `app/src/from-other-apps.ts` reads it once, on opening or coming back to the app, clears it, and opens `/want` with a name to search for and the link. Nothing fetches the shared page.
3. The link is saved with the place to try as `link`, and syncs with it. It must pass `isWebLink` in `app/src/web-link.ts`.

See [the decision](adr/2026-12-26-a-shared-page-is-kept-as-a-link.md).

## Saving to the account

1. Everything logged, changed or deleted is noted in the `unsent` table in the same step, signed in or not. That way, signing in later sends it all.
2. When someone is signed in, the app sends what is in `unsent`, asks for what is new, then sends and fetches photos. It does this a second after a change, on opening, and again after a wait if it fails.
3. A row leaves `unsent` only once the server has it. If it changed again meanwhile, it stays.
4. Each visit or place to try is one row on the server, with its place inside. The change with the latest time is kept. A phone always gives a change a later time than the one it replaces, even if its clock is slow. A time far ahead of the server's clock is kept as the server's own. If the account passes over a change because it has a later one that the phone had already seen, the phone sends the change again with a later time. A deleted visit stays deleted, even if another phone changes it later.
5. A phone may fetch details that only a newer version of the app knows. It keeps them beside the visit, unread, and sends them back with its next change, so that an older version never erases them. They are dropped if the diary moves to another person's account.
6. Signing out removes the diary from the phone. If the account signs the phone out, the diary stays, unless the account was deleted.

If this phone can't take something from the account, such as a visit that only a newer version of the app can read, it saves the rest and notes that one in the `unread` table. The profile counts them. After an update, the app goes back to just before the first of them and asks again, once for each version.

If something has waited for more than three days, the profile says so. The phone notes when a try first left something behind, and forgets it once everything is sent.

If the account is full, the server names what it had no room for. That stays in `unsent`, isn't sent again until something else was saved or deleted, or the app is opened again, and the profile says so. Changes that the server can never take wait in the same way, without the card.

If the server says that this version of the app is too old, everything waits in `unsent` until the person updates. See [Old versions](old-versions.md).

The lists are in `app/src/outbox.ts`, the sending is in `app/src/sync.ts`, and the server's part is in `server/src/diary.ts`.

## Lists

The server keeps lists and who is in them. The app shows them to people with an account.

1. The owner makes a list, and chooses whether only they, the people in it, or anyone can open it.
2. They send someone a link. It lets one person in, once, within 14 days. It opens without signing in to show who is asking, but joining needs an account.
   - The owner can stop the links that nobody has used. Making the list "Only me", or removing someone, stops them too.
   - iOS opens the link in the app, on its `/join` screen, because `server/src/app-links.ts` and `associatedDomains` in `app/app.json` name each other. Without the app, or in a version up to 1.24, it opens a plain web page, `server/src/join-page.ts`, whose button hands the code to the app.
   - The code comes after a `#`, so opening the link never sends it to the server. The app then sends it in a body.
3. Someone who already shares a list can be asked into another without a link, and says yes or no.

4. Each visit or place to try names the lists it is in, inside its own row. The app offers them as ticks in `app/src/ui/list-ticks.tsx`. When the server keeps a change, it files it in those lists, if the person is in them.
5. The others get only the place, day, score, dishes, photos and whether the person would go back. `forOthers` in `server/src/list-entries.ts` names what is shared, so anything new stays private.
6. When someone leaves, their visits leave the list with them. The owner can also take out a single visit, and then it stays out for good.

7. Comments and reactions belong to one visit in one list. They go when the visit leaves the list, or when whoever wrote them does.
   - "Interested" is kept apart from reactions, in `list_interests` (`server/src/list-interests.ts`). Only people in the list can say it or see it, only about a place to try, and nobody is notified. The row hangs on the person's place in the list, so it goes however they leave.
8. The server counts what others added since someone last looked. The phone sends back the time it got with the list, so nothing added in between is missed.

9. The phone keeps the server's last answers in its `answers` table, so lists can be read without signal. `app/src/lists.ts` is the only file that asks. Another account on the same phone starts with none.

`mayOpen` in `server/src/lists.ts` is the one rule for who can open a list. Beside it, `isPaused` leaves out what the others put in a list while it is "Only me". `inList` in `server/src/list-entries.ts` uses both.

What people outside a list said there shows only while it is public. `isGuestGone` in `server/src/lists.ts` hides their comments and reactions from its people the rest of the time, and leaves them out of what is new. Nothing is deleted, so making the list public again brings them back.

Everyone else finds public lists by town, in `app/src/app/public/`. The towns come with the app, in `app/src/towns.json`. The server's part is `server/src/public-lists.ts`, where `isShown` is the one rule for what they see: the owner's visits, those of anyone who agreed, and what was said about them while the list was public. They can comment and react too, through the same addresses as the people in the list (`server/src/list-talk.ts`). They get the month of each visit and never the day: `forOutsiders` there sends the first of the month, because versions up to 1.26 need a whole date, and `readPublicList` in `app/src/lists.ts` keeps only the month. The phone never keeps these lists, so one that is made private is gone at once.

A search around a town puts first the lists with the most places that more than one person has been to, plus the people outside the list who reacted, each counted once. The number of places only settles a tie, so invented visits don't lift a list. Both counts use only what whoever searches can see in public lists there (`worth` in `server/src/public-lists.ts`).

Blocking, reporting and the softer words are in `server/src/safety.ts`, `server/src/reports.ts` and `server/src/mild-words.ts`. What we do about a report is in `server/src/safety-actions.ts`. The owner's private page (`server/src/owner-reports.ts`, with its sign-in in `server/src/owner.ts`) and the commands in `server/safety/` both use it: see [Reports](safety.md). The app asks for them in `app/src/safety.ts`, and takes someone who was blocked out of the lists it keeps. `areApart` also covers anyone we suspended. `signedIn` in `server/src/signed-in.ts` turns down everything they could change, except their own diary and leaving. Someone can still report what they can no longer see, because whoever posted it may have removed or blocked them. The answer never says whether it is there. Anything new that shows one person something of another's must use `areApart`, and `mild` too if everyone can read it. A photo that people outside a list can see must use `isWaiting`, which holds back those of new accounts and those that two people reported.

Anything that gives one person a photo of another's, or its name, must also use the rule in `server/src/photo-checks.ts`. When checks are on, others get only photos that Google has cleared, and a photo's author gets `hiddenPhotos` or `photoHidden`, which say why others don't see it. Triggers note each photo that others could see in `photo_checks`, and it is checked after the answer to the phone, or by the job that runs every minute on the live server. The test server has no such job, so there a photo that couldn't be checked waits until someone saves something. Checks are off until `check-photos` switches them on: see [Reports](safety.md) and [the decision](adr/2026-12-26-a-computer-checks-shared-photos.md).

## The Terms and Conditions

The code calls the Terms and Conditions the rules. They are a page on the server, `/terms` (`server/src/rules-page.ts`). `/me` says which version someone still has to accept, and the app's `/rules` screen sends their yes to `/me/rules`. `server/src/rules.ts` refuses what they can't do in public before that, and the app then opens the screen. See [the decision](adr/2026-12-25-rules-come-before-public.md), and [old versions](old-versions.md) for those that can't ask.

## Deleting an account

1. Apple or Google asks the person to sign in once more, and the server checks that it is the same account. Versions of the app that can't ask are let through: see `docs/old-versions.md`. Apple also gives the phone a code that works once, for five minutes.
2. The server uses the code to take TasteDiary off their Apple account. If that fails, it deletes the account all the same, as Apple asks.
3. The server deletes their photos, then their row in `people`. Everything else about them goes with that row. In the same step, it notes the hash of each signed-in phone's key in `deleted_sessions`, for a year, with nothing about whose they were. If we had banned them, a scrambled code of how they signed in stays too, so that they can't start again.
4. The phone deletes its diary. Any other phone that was signed in does so the next time it connects, when the server answers `signed_out` with `why: "account_deleted"`. The phone that asked gets the same answer if the first one was lost.

Only that exact answer erases a diary, and only one that was in that account. An account that goes in any other way must not write to `deleted_sessions`, so that its phones keep what they have. Versions of the app that don't know the reason sign out and keep their copy.

## Notifications

Settings has a switch for each kind (`app/src/notices.ts`), and the iPhone asks for permission at the first one. The phone sends Apple's address for it, and which kinds it wants, to `/me/device` (`server/src/notices.ts`), again at each start because Apple can change the address. The address belongs to the phone's sign-in, so signing out removes it. After an invitation, comment or reaction is saved, the server hands Apple a short notice for each phone that wants it. It names the person and the list, never what was said. An invitation softens strong words in both, as public lists do. To keep to the limits for a day, `notice_counts` holds how many each person's doings sent another today, in UTC. Earlier days are deleted with the next notice, or by the check that runs three times a day.

- Someone hears about a comment on their own visit, or on one they commented on before. The rules in "Lists" decide whether they may see it, and only then are they told.
- Sending happens after the answer to the phone, and a problem there never undoes what was saved. Nothing is tried again.
- When Apple says that a phone is gone, its address is deleted.
- The test server uses Apple's test service, which reaches only development builds. The live one reaches only TestFlight and App Store builds.

## Writing to us

The form in Settings sends to `/contact` (`server/src/contact.ts`), which emails it to us and keeps nothing. New reports send an email too, without what was said. The live server looks three times a day for a report that has waited two days, and reminds us once a day at most (`remindUs` in `server/src/reports.ts`). Until a report is handled, it keeps what others could see of the visit it is about, with copies of the photos under `people/<person>/reports/`. The same job then lets go of them. A copy of an urgent report, for up to 7 days, and what the law makes us keep for longer are held apart, under `held/` and in tables that don't go with the account: see `server/src/held.ts`. `server/src/mail.ts` sends both, through Cloudflare. It is free, because it only writes to our own inbox, which was confirmed by hand. Writing to anyone else needs Cloudflare's paid plan. Emails from the test server come from "TasteDiary test".

`tastediary@lucasgomes.dev` is forwarded to the same inbox by Cloudflare's Email Routing on that domain.

## Secrets

| Secret | What it is |
|---|---|
| `APPLE_PRIVATE_KEY` | The Sign in with Apple key, used only in `server/src/apple.ts` |
| `CONTACT_INBOX` | The inbox for messages and reports. It is somebody's own address, so it is never in the code. |
| `APNS_PRIVATE_KEY` | The key for sending notifications, used only in `server/src/apns.ts` |
| `BAN_KEY` | Any long random text. It scrambles the sign-ins of banned people who delete their account (`server/src/banned.ts`). The server works without it, and then a ban ends with the account. A new key forgets the old bans, so don't change it. |
| `GOOGLE_VISION_KEY` | An API key that may only use Google's Cloud Vision API, used only in `server/src/photo-judge-google.ts`. A different one on each server. The server works without it while photo checks are off. Once they are on, new photos wait without it. |
| `REPORTS_ADDRESS`, `ACCESS_TEAM`, `ACCESS_APP`, `OWNER_EMAIL` | The private page for reports: its name (`reports.tastediary.lucasgomes.dev`), the team's sign-in address (`https://TEAM.cloudflareaccess.com`), the AUD tag of its Access application, and the one email address that may come in. Used only in `server/src/owner.ts`. Only on the live server. Without all four there is no page. |

The two servers have different Apple keys, named in `server/cloudflare.config.ts`. The test one's notification key reaches only Apple's test service and this app. Never put a live key on the test server: it runs pull requests before anyone has read them. Apple allows two Sign in with Apple keys for each app and both are in use, so to replace the live one, revoke the test one first.

Set each secret by hand, on `tastediary-staging` and on `tastediary`, with `npx cf workers secrets bulk-edit --worker NAME --file FILE`, and delete the file afterwards.

### Keys that deploy

Each is called `CLOUDFLARE_API_TOKEN`, and lives in its own environment on GitHub. Building never happens in a step that has one.

| Environment | Who can use it | What its key may do |
|---|---|---|
| `test` | Pull requests from this repository, not from copies of it | Change the test server, and run database steps |
| `live` | `main` only | Change both servers, and run database steps |
| `places` | `main` only | Read and write the `places` bucket |
| `backups` | `main` only | Read and change the databases, and read and write the `tastediary-backups` bucket |

Cloudflare can limit a key to one server or one bucket, but not to one database. See `docs/adr/2026-12-25-each-deploy-has-its-own-key.md`.

## Downloading the diary

1. "Download my diary" in Settings says what the file holds, and how many photos aren't on the phone.
2. `app/src/download.ts` writes a zip to the cache folder, one photo at a time, then the page (`app/src/download-page.ts`) and `tastediary.json`. The server isn't asked for anything.
3. The share sheet opens. The zip is deleted at once if it went nowhere, or after five minutes. Starting the app clears any that is left.

See `docs/adr/2026-12-25-a-download-is-a-copy-to-keep.md`.

## Privacy

Help and safety is `server/src/help-page.ts`, at `/help`. It names buttons and says what they do, so change it with them.

The privacy policy is `server/src/privacy-page.ts`, at `/privacy` on the server. The app's Settings open it over the app, as `openPage` in `app/src/link.ts` does for every web page. Its sentences are promises, so when what is kept, shared or logged changes, change the page in the same pull request. [Privacy promises](privacy-promises.md) says what each one rests on.

- With an account, notes and the names of who was there are stored on the server too. Only that person can read them.
- The app reads your location only while a screen needs it, and never saves it. The diary needs it to say which places to try are near (`app/src/nearby.ts`). That is worked out on the phone, and nothing is sent.
- The server is asked for a square about 3 km across, never your exact position, at the address that keeps no record of which one.
- The map comes from OpenFreeMap, which can see which area of the map you look at. The diary's map opens where you are, so it sees that too, without a name. The app draws it in its own colours, from `app/src/ui/map-style.ts`.

## Getting changes out

| What | How |
|---|---|
| Server | Deploys itself after a merge to `main`, once the app and server checks pass |
| App | Built for TestFlight when someone starts it, with a version worked out from the commits. See [TestFlight](testflight.md). |
| Places | Published on the 28th of each month, or by hand. See [place data](place-data.md). |

There are two servers from the same code: a test one, then the live one. Each has its own database and photos, and both read the same UK places. A push to `main` deploys the test server first, and the live one only if that is healthy.

`server/deploy.sh` does both. If the new version doesn't say it is healthy within about a minute, it puts the one before it back and fails. That doesn't undo database steps.

A version can be healthy and still be wrong. To go back by hand, find the version you want, newest first, then put it back. Run both in `server/`:

```bash
npx cf workers deployments list --worker tastediary
npx cf workers deployments create --worker tastediary --strategy percentage --versions '[{"version_id":"VERSION","percentage":100}]'
```

The next merge deploys `main` again, so undo the bad change there too.

## Backups

`.github/workflows/backup.yml` copies the live database every night to the `tastediary-backups` bucket, after checking that the copy loads. For 28 days nothing in that bucket can be changed or deleted, not even by the key that writes it. After 29 it is deleted, because the privacy policy says 30. Only someone who can change the bucket's own rules could get round that.

Photos have no second copy. Losing the whole Cloudflare account would lose the copies too. See [when things go wrong](runbook.md) for how to bring data back.

## When something fails

| What | How Lucas hears of it |
|---|---|
| The live server, its database or its files don't answer | GitHub asks `/health` at both addresses about every ten minutes, though it can run late, and opens an issue for Lucas. The issue closes itself when the server answers again. See `.github/workflows/live-server.yml`. |
| The nightly copy of the database | GitHub opens an issue, which closes itself after the next good copy. |
| The monthly update of UK places | The same, until a run works. Phones keep the last good places meanwhile. |
| The server answers, but with errors | Cloudflare counts the error lines our own code logs, and emails when there are 5 in 15 minutes. This is a monitor in Cloudflare's dashboard, under Observability, Alerts. |

Neither keeps anything new about people. GitHub only sees whether `/health` answers. `/health` also says which version is running.

To try the first one out, start the workflow by hand with an address that doesn't exist, then again with one that does. GitHub stops a schedule after 60 days without a commit, and emails before it does.

## Limits on the server

They are far above what anyone does by hand, and stop one person or script from filling the server or a public page, or keeping it busy. The phone says in words which one was met, except for how fast it may save: then it waits and tries again.

| What | At most |
|---|---|
| Visits and places to try in an account | 10,000, with 20 MB of text in all |
| Photos in an account | 5,000, of 3 MB each |
| Photos that Google looks at | 5,000 in a calendar month for everyone together, and 200 on the test server, on the same bill. Then new ones wait until the next month |
| Changes of someone's own photo | About 60 a minute, of 1 MB each |
| Visits and places to try of one person in a list | 500 |
| Saving to the account | About 60 batches of changes and 300 photos a minute, and 25,000 database rows a day |
| Changes to lists, invitations, comments, reactions and "Interested" | About 60 a minute for each person |
| Lists | 100 of your own, and 200 with those of others |
| People in a list | 10, with those who were asked |
| Unused links for a list | 20, for 14 days each |
| Comments on a visit in a list | 200, of which the last 50 are for people in the list, and 20 from anyone else |
| Reading public lists and the people in them | 120 a minute for each person, without the photos |
| Lists of one person in a search around a town | 3, those that come first |
| Reports | 10 a day for each person, and 10 more that a child may be in danger. The same thing reported again by the same person counts as one. |
| Notifications to one person about another | 5 a minute of each kind, and 20 a day in all |
| Notifications to one person about everyone | 60 a day |
| Notifications of an invitation to the same list | One a day |
| Messages from Contact us | 3 a minute from one internet address, and 20 in all. What the first turns down doesn't count for the second. |
| Codes for signing in | 10 a minute from one internet address |
| Files of UK places | 300 a minute from one internet address. A move of the map asks for up to nine |
| `/health`, `/join`, `/privacy`, `/help`, `/terms`, `/rules` and the file that links the app to our address | 60 a minute each from one internet address |

A whole IPv6 network, a /64, counts as one internet address. The server reads the address to count and never logs or saves it. Cloudflare counts in each of its locations separately, and only roughly. We tried it on the test server: a steady stream over one connection was held back, but hundreds of requests over new connections all got through. So these slow a careless script down, and don't stop a determined one.
