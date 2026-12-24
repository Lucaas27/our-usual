# The phone finds towns and postcodes by itself

Replaces "There is no address or town search" in "The diary's map opens where you are". The owner asked for it on 24 December 2026, because the map's search looked as if it did this already.

## Decision

- The diary's map can go to a UK town, a smaller area, a full postcode or its first half.
- The data comes with the app: towns and postcodes from GeoNames, and smaller areas from Ordnance Survey's Open Names. Nothing that people type is sent or saved.
- Only the first half of Northern Ireland's postcodes is included. Using the rest in a business needs a licence of its own.
- Streets and house numbers aren't included.

## Why

It works without signal, costs nothing and can't be cut off. It adds about 5.5 MB to the app. New postcodes are missing until someone makes the files again, about once a year.

## Rejected

- **An outside search service.** It would see everything people type, and add a provider that could cut us off.
- **Our own server.** It would need a signal and see what people type, only to save a few megabytes.
- **Only the first half of every postcode.** Much smaller, but M4 alone covers more than a kilometre.
