# AGENTS.md

TasteDiary is an iPhone-first app for logging the places you eat and drink. `docs/spec.md` is the approved product; `docs/architecture.md` shows how the parts fit together; `design/` holds the approved screens in dark and light.

## Project Instructions

- Read the matching ADRs in `docs/adr/` before changing an area, and work within them.
- Never put made-up places in the app itself. Tests may use them.

## Where Things Live

- `server/`: Cloudflare Worker (Hono) and its D1 database. Settings are in `cloudflare.config.ts`.
- `app/`: Expo app. Screens are in `src/app/`, shared parts in `src/ui/`, colours in `src/theme.tsx`, saved places and visits in `src/places.ts`, the search for real places in `src/uk-places.ts`, location in `src/search-area.ts`, what other apps share in `src/from-other-apps.ts`, the account in `src/account.ts`, saving to it in `src/sync.ts`, reading menus in `src/menu.ts` with its native part in `modules/menu-reader/`.
- `place-data/`: the job that copies UK places from Overture Maps to the `places` bucket. See `docs/place-data.md`.
- `release/`: works out the app's version from commit messages, and checks how they are written.
- `docs/privacy-promises.md`: what each promise on the privacy page (`server/src/privacy-page.ts`) rests on. Read it before changing what is kept, shared, logged or sent to another company, and change the page first.
- `docs/launch.md`: everything that must happen before launch. Tick it there.
- `docs/our-own-address.md`: the live server's two addresses, and what may never be part of one. Read it before adding a route.
- `docs/runbook.md`: what to do when the server, the data or a key goes wrong. Read it before changing the live database by hand.
- `docs/outside-services.md`: what we rely on that others run, their terms, and what happens when one stops. Add to it with any new service.
- The four are separate npm projects. Run `npm install` inside the one you are changing.

## Commands

- `npm run setup`: install all four. `npm run check`: format, lint, types and tests for all of them.
- `npm run check` or `npm run format` inside `server/`, `app/` or `place-data/` for one of them.
- `cd place-data && npm run publish-places -- --dry-run`: build and check the place files without uploading them. Needs no key.
- `cd app && npm run ios`: build and open on a simulated iPhone. Expo Go can't run it, because the map needs native code.
- `cd app && npm run test:main-path` or `npm run test:upgrade`: try the real app on a simulated iPhone of its own. See `docs/testflight.md`.
- `app/simulator/big-diary/run.sh`: measure the app with a very large made-up diary. See `docs/big-diary.md`.

## Gotchas

- Use the project's own `cf` (`npx cf`, inside `server/`), not a global one. Never add a Wrangler config.
- A push to `main` deploys the test server, `tastediary-staging`, then the live one if the first is healthy. A pull request that changes `server/` goes to the test server by itself once its checks pass, so try it there before merging. There is only one, so the latest pull request wins.
- CI never creates Cloudflare resources. Create a new database or bucket by hand first, then add its name and ID to `cloudflare.config.ts`.
- `app/ios` and `app/android` are generated and ignored by git. Change `app.json` instead.
- `server/migrations/` holds the server's database steps. A push to `main` runs new ones just before the new code, so they must also suit the old code. Never edit one that has shipped.
- The app uses the test server in development and the live one in TestFlight builds. `EXPO_PUBLIC_SERVER` names another, such as one on this Mac. See `app/src/server.ts`.
- `app/src/db.ts` holds the phone's database steps. Add new ones to the end; never edit one that has shipped.
- A visit's fields in an account only ever grow, and every new one is optional. Older versions of the app pass on the ones they don't know (`unknownIn` in `app/src/records.ts`). A version that starts to know one adds it to the lists there, and asks for the whole diary again in its database step, as `note_shared` did.
- Tests run the phone's SQL on Node's SQLite, so only a simulated iPhone proves the real one. `npm run test:upgrade` does, for a new database step.
- Add app libraries with `npx expo install`, which picks the version that fits this Expo release.
- Any code that changes a visit or place to try must call `noteChange` from `app/src/outbox.ts` in the same database step, or the account never hears of it.
- `app/src/squares.ts` and `app/src/postcode-pack.ts` are shared with `place-data/`, which runs them in Node, so they must not import anything.
- Published place files never change. To fix one, publish a new version with `--again`.
- TestFlight builds start by hand, from `main`. See `docs/testflight.md`. The part that builds must never get a secret.
- Installing fails if a package wants to run a script that `allowScripts` in that `package.json` doesn't name. Look at what the script does, then `npm approve-scripts <package>`, or name it with `false` if it works without.
- Every action in a workflow is pinned to a full commit ID, with its version in a comment.
- Secrets live in GitHub secrets. Never put one in a file here.

## Commits

Write every commit as `type(scope): summary`. A check on each pull request enforces it, because the app's version comes from these. Give `aicommit` this rule in its instructions.

| Start with | For | App version |
|---|---|---|
| `fix:` | Something that was wrong and people would notice | 1.0.0 to 1.0.1 |
| `feat:` | Something new people can do | 1.0.0 to 1.1.0 |
| `feat!:` | A change that breaks what people already had | 1.0.0 to 2.0.0 |
| `docs:` `test:` `refactor:` `build:` `ci:` `chore:` | Everything else | Stays the same |

- Use the scope `server` or `place-data` for a change to only that part. It never raises the app's version. For the app, leave the scope out or use `app`.
- The summary of a `feat` or `fix` appears in the release notes, and later in the App Store, so write it for the people using the app. Each release adds them to `CHANGELOG.md` by itself. Never edit that by hand for a new version.

## Pull Requests

- Never push to `main`. Only a release does, to add its notes. Put each piece of work on its own branch and open a pull request. Merge it once its checks pass and you are confident in it; otherwise leave it for Lucas and say why. Merging deploys the server.
- Dependabot's small security fixes merge by themselves. The ones assigned to Lucas need a person: see `docs/adr/2026-12-25-small-security-fixes-merge-themselves.md`.
- Keep each pull request to one change. Start the description with what changed and how to try it, in a few short lines.
- When a screen changes, show simulator screenshots in dark and light in the description. `gh` can't upload images, so push them to the `screenshots` branch, which is never merged, in a folder named after the work branch. Embed them with their `raw.githubusercontent.com` URLs.
- The repo is public. Screenshots must show only made-up data.

## Validation

Run `npm run check` before every commit. For a change people can see, also look at it on a simulated iPhone in dark and light.
