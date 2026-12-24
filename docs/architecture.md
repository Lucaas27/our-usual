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
- **The server** hands out place files and looks after accounts. Its D1 database holds people, how they sign in, which phones are signed in, and each person's diary: one row for each visit or place to try. Photos are in a private bucket.
- **The place-data job** turns Overture's data into small files, once a month.

Each is its own npm project, and so is `release/`, which works out the app's version. The app and the job share one file, `app/src/squares.ts`, which defines the map squares and the layout of a place file.

## What the phone keeps

| What | Where | If it's lost |
|---|---|---|
| Places, visits and "want to try" | `tastediary.db`, in SQLite | Comes back from the account, or from a saved copy |
| Photos | Files in the app's `photos` folder. The database holds their names. | Comes back the same way |
| Your session key, name and how you sign in | The phone's keychain | Sign in again |
| The photo of you | A file in the app's `profile` folder | Downloaded again |
| UK places near you | `uk-places.db`, in the cache folder | Downloaded again |

## Signing in

1. The app asks the server for a one-time code, then opens Apple's or Google's own sign-in with it.
2. Apple or Google returns a signed token with the code inside. The app sends it to the server, which checks it and returns a session key.
3. Every later request about the account carries that key. If the server no longer knows it, the app signs out.

The code is in `app/src/sign-in.ts` and `app/src/account.ts`, and in `server/src/accounts.ts`. Google opens in the phone's secure browser sheet through `expo-auth-session`, because the usual Google library charges for one-time codes.

## Logging a visit

1. The app finds the map square you're in, or the one you chose on the map, and the eight around it. It downloads any it doesn't have.
2. The search runs on the phone, so what you type is never sent.
3. Photos are remade as small copies without location or camera details.
4. The visit, the place's details and the photos are saved together, or not at all.

## Saving to the account

1. Everything logged, changed or deleted is noted in the `unsent` table in the same step, signed in or not. That way, signing in later sends it all.
2. When someone is signed in, the app sends what is in `unsent`, asks for what is new, then sends and fetches photos. It does this a second after a change, on opening, and again after a wait if it fails.
3. A row leaves `unsent` only once the server has it. If it changed again meanwhile, it stays.
4. Each visit or place to try is one row on the server, with its place inside. The change with the latest time is kept. A phone always gives a change a later time than the one it replaces, even if its clock is slow. A deleted visit stays deleted, even if another phone changes it later.
5. Signing out removes the diary from the phone. If the account signs the phone out, the diary stays.

The lists are in `app/src/outbox.ts`, the sending is in `app/src/sync.ts`, and the server's part is in `server/src/diary.ts`.

## Deleting an account

1. If the account opens with Apple, Apple asks the person to confirm. That gives the phone a code that works once, for five minutes.
2. The server uses the code to take TasteDiary off their Apple account. If that fails, it deletes the account all the same, as Apple asks.
3. The server deletes their photos, then their row in `people`. Everything else about them goes with that row.
4. The phone deletes its diary. Any other phone is signed out, and keeps what it has.

## Secrets

`APPLE_PRIVATE_KEY` is the only one the server has. It is the Sign in with Apple key, used only in `server/src/apple.ts`. Set it by hand on both `tastediary-staging` and `tastediary` with `npx cf workers secrets bulk-edit --worker NAME --file FILE`, and delete the file afterwards.

## Saving and restoring a copy

Offered only on a phone that has no account.

1. "Save a copy" writes everything into one zip, `tastediary.json` and the photos, then opens the share sheet. The zip is deleted the next time the app starts.
2. "Restore from a copy" checks the whole list, then adds the visits and places to try that are missing, all in one step.

The code is in `app/src/backup.ts`, and `app/src/zip.ts` reads and writes the file a photo at a time.

## Privacy

- With an account, notes and the names of who was there are stored on the server too. Only that person can read them.
- A saved copy holds notes and people's names. It goes only where its owner sends it.
- The app reads your location only while a screen needs it, and never saves it.
- The server is asked for a square about 3 km across, never your exact position. It keeps no log of which one.
- The map comes from OpenFreeMap, which can see which area of the map you look at.

## Getting changes out

| What | How |
|---|---|
| Server | Deploys itself after a merge to `main`, once the app and server checks pass |
| App | Built for TestFlight when someone starts it, with a version worked out from the commits. See [TestFlight](testflight.md). |
| Places | Published on the 25th of each month, or by hand. See [place data](place-data.md). |

There are two servers from the same code: a test one, then the live one. Each has its own database and photos, and both read the same UK places. A push to `main` deploys the test server first, and the live one only if that is healthy.
