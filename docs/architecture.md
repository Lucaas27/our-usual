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
```

## The three parts

- **The app** does nearly all the work. It saves visits, searches places and draws the map.
- **The server** hands out place files and looks after accounts. Its D1 database holds people, how they sign in, which phones are signed in, and each person's diary: one row for each visit or place to try. Photos are in a private bucket.
- **The place-data job** turns Overture's data into small files, once a month.

Each is its own npm project, and so is `release/`, which works out the app's version. The app and the job share one file, `app/src/squares.ts`, which defines the map squares and the layout of a place file.

## What the phone keeps

| What | Where | If it's lost |
|---|---|---|
| Places, visits and "want to try" | `tastediary.db`, in SQLite | Restored from a saved copy, if there is one |
| Photos | Files in the app's `photos` folder. The database holds their names. | Restored from the same copy |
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

## Saving and restoring a copy

1. "Save a copy" writes everything into one zip, `tastediary.json` and the photos, then opens the share sheet. The zip is deleted the next time the app starts.
2. "Restore from a copy" checks the whole list, then adds the visits and places to try that are missing, all in one step.

The code is in `app/src/backup.ts`, and `app/src/zip.ts` reads and writes the file a photo at a time.

## Privacy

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
