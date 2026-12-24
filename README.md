# TasteDiary

An iPhone app for logging the places you eat and drink: what you had, what you thought, and where to go next.

<p>
  <img src="https://raw.githubusercontent.com/Lucaas27/tastediary/screenshots/photos/list-dark.png" width="240" alt="A list of places visited, each with a photo and a score">
  <img src="https://raw.githubusercontent.com/Lucaas27/tastediary/screenshots/map-pins/pins-dark.png" width="240" alt="The same places on a map, with scores as pins">
  <img src="https://raw.githubusercontent.com/Lucaas27/tastediary/screenshots/photos/place-dark.png" width="240" alt="One place, with its average score and its visits">
</p>

## What works today

- Log a visit with a score, photos, notes and price. It's saved on the phone, so it needs no signal.
- Keep a list of places to try.
- Search about 390,000 UK food and drink places, or add one by hand.
- See your visits by date, on a calendar or on a map, and search them.
- Sign in to save everything to your account, and get it back on another phone. Without an account, save a copy yourself.

Accounts and shared lists are planned. Until then, your visits are only on your phone and in the copies you save, so save one before deleting the app. The [product spec](docs/spec.md) describes the whole first version.

## Run it

You need a Mac with Xcode and the Node version in `.nvmrc`.

```sh
npm run setup           # install everything
cd app && npm run ios   # build it and open it on a simulated iPhone
```

The first build takes several minutes. Expo Go can't run the app, because the map needs native code. The app uses the live server, so there's no server to start and no key to set up.

Run `npm run check` in the main folder before you commit. It covers format, lint, types and tests.

## What's here

| Folder | What it is |
|---|---|
| `app/` | The iPhone app, made with Expo and React Native |
| `server/` | The server, a Cloudflare Worker |
| `place-data/` | The monthly job that prepares the UK places |
| `release/` | Works out the app's version from commit messages |
| `design/` | The approved screens |
| `docs/` | The documents below |

## Read more

- [Architecture](docs/architecture.md): how the parts fit together
- [Place data](docs/place-data.md): where the places come from, and how good they are
- [TestFlight](docs/testflight.md): putting a new version on an iPhone
- [Decisions](docs/adr/): what was chosen, and why
- [AGENTS.md](AGENTS.md): working rules for coding agents, useful for people too

Places come from Overture Maps Foundation and its sources. The map is from OpenFreeMap, © OpenMapTiles, with data from OpenStreetMap.
