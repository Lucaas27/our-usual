# AGENTS.md

Our Usual is an iPhone-first app for logging the places you eat and drink. `docs/spec.md` is the approved product; `design/` holds the approved screens in dark and light.

## Project Instructions

- Read the matching ADRs in `docs/adr/` before changing an area, and work within them.
- The places in `app/src/places.ts` are made up and labelled as examples on screen. Replace them with real ones; don't build on them.

## Where Things Live

- `server/`: Cloudflare Worker (Hono) and its D1 database. Settings are in `cloudflare.config.ts`.
- `app/`: Expo app. Screens are in `src/app/`, shared parts in `src/ui/`, colours in `src/theme.tsx`.
- The two are separate npm projects. Run `npm install` inside the one you are changing.

## Commands

- `npm run setup`: install both. `npm run check`: format, lint, types and tests for both.
- `npm run check` or `npm run format` inside `server/` or `app/` for one side.
- `cd app && npm run ios`: build and open on a simulated iPhone. Expo Go can't run it, because the map needs native code.

## Gotchas

- Use the project's own `cf` (`npx cf`, inside `server/`), not a global one. Never add a Wrangler config.
- A push to `main` deploys the live server once both checks pass. There is no test server.
- CI never creates Cloudflare resources. Create a new database or bucket by hand first, then add its name and ID to `cloudflare.config.ts`.
- `app/ios` and `app/android` are generated and ignored by git. Change `app.json` instead.
- Add app libraries with `npx expo install`, which picks the version that fits this Expo release.
- Secrets live in GitHub secrets. Never put one in a file here.

## Validation

Run `npm run check` before every commit. For a change people can see, also look at it on a simulated iPhone in dark and light.
