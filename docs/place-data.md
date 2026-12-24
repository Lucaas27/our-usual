# Where place data comes from

## How it reaches the phone

1. `.github/workflows/places.yml` runs on the 25th of each month, after Overture's monthly release, or by hand from the Actions tab.
2. `place-data/` reads the UK's food and drink places and writes one compressed file per map square. The squares are standard web map tiles at zoom 13, about 3 km across.
3. It stops, changing nothing, if the result looks wrong: too few places, places outside the UK, an empty town or kind, files too big, or a sudden drop.
4. It uploads everything as a new version, named by date and time, and reads the list back to check that every file arrived.
5. Last, it switches `current.json` to the new version. Older versions stay in the bucket, about 20 MB each.
6. The phone asks the server which version is current at most once a day, then downloads the squares around you. It does the same for the part of the map you look at. `app/src/uk-places.ts` keeps and searches them.

To run it from a computer, set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, then use `npm run publish-places` in `place-data/`:

| Option | Use it to |
|---|---|
| `--dry-run` | Build and check only. The files go to `place-data/out`, and no key is needed. |
| `--again` | Publish an Overture release that is already live, after changing how files are built. |
| `--accept-drop` | Publish although there are far fewer places than before, once you know why. |
| `--use 2026-12-23-1015` | Go back to an older version. Phones follow within about a day. |

## What the app must credit

Overture's places come from several sources, each with its own licence. All allow commercial use. The app has a credits page, `app/src/ui/credits.tsx`, reachable from the place search and the map's credit line. Settings should link to it too, once there are settings. It must have:

- "Places from Overture Maps Foundation, overturemaps.org", linked to Overture's [list of sources](https://docs.overturemaps.org/attribution/).
- "Copyright 2024 Foursquare Labs, Inc. All rights reserved", a link to Foursquare's [notice](https://opensource.foursquare.com/places-notice-txt/), and a copy of the [Apache 2.0 licence](https://www.apache.org/licenses/LICENSE-2.0).
- A line saying that we changed the data: we kept only UK food and drink places, shortened addresses and sorted them into our own kinds.
- A link to the [CDLA Permissive 2.0 licence](https://cdla.dev/permissive-2-0/), which covers Meta, BrightQuery, Microsoft and most of the others. AllThePlaces is CC0 and asks for nothing.

The wording and links also travel with every version, under `credits` in `current.json`. Change both together. Check Overture's list again now and then, because sources change. The map needs its own credit, to OpenFreeMap and OpenStreetMap.

## Towns

Browsing public lists needs a list of UK towns to choose from. `app/src/towns.json` comes with the app: about 4,000 towns, villages and London districts with at least 1,000 people, from [GeoNames](https://www.geonames.org/). Its licence, [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/), allows commercial use. The credits page must name GeoNames, link to the licence and say that we changed the data.

To bring it up to date, about once a year, download `cities500.zip` and `admin2Codes.txt` from `https://download.geonames.org/export/dump/` into a folder, unzip the first, then run `node src/towns.ts <folder>` in `place-data/`.

# Test results

Tested on 23 December 2026, using Overture's 16 December release, that day's food hygiene register and OpenStreetMap extracts. OpenStreetMap was used as the independent check: how many of its food and drink places does each source also have?

| Area | OpenStreetMap places | Overture | Hygiene register | Either one |
|---|---|---|---|---|
| Haggerston, London | 957 | 78% | 57% | 85% |
| Shrewsbury | 235 | 84% | 75% | 91% |
| Hawes, rural Yorkshire | 27 | 55% | 14% | 66% |

Overture counts use places it doesn't mark as permanently closed, with a confidence score of at least 0.5.

## What the results mean

- Overture is the best single source. Adding the register helps by 7 to 11 percentage points.
- Rural cover is weaker, so adding a place by hand must be easy.
- Overture is noisy. In London, 59% of its places matched neither other source (48% in Shrewsbury). Some are real places the others lack, and some are junk, such as an awards company listed as a restaurant. Search should rank by name, distance and confidence, and let people report a wrong place.
- 11% of the register's UK food places have no location, and more than 35% in some council areas. Those need a postcode lookup or are skipped.
- Split into 3 km map squares and compressed, all 389,944 places come to about 22 MB. Central Manchester with its neighbouring squares is about 240 KB, and the largest single square is 212 KB.

## Limits of the test

- Matching was by similar name within 250 metres, so spelling differences count as misses.
- Three areas only, and nobody checked the places in person.
- OpenStreetMap has gaps and closed places too.

## Rejected

- **Google Places:** its rules don't allow saving names and addresses, and nearby search costs $32 per 1,000 after 5,000 free a month.
- **Foursquare directly:** needs an account and a token, and Overture already includes some of its places.
- **OpenStreetMap place data:** good quality, but share-alike rules would apply to our copy.
