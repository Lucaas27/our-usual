# The diary's map opens where you are

Replaces "Maps go to where you are only when you tap", from 23 December 2026. The owner asked for the change on 24 December 2026.

## Decision

- The diary's map goes to where you are once as it opens, if location is already allowed. It never asks for permission. It stays put once you've moved it or tapped a place.
- Without location, it opens on your saved places, the area you last chose or central Manchester.
- Since 26 December 2026, the maps for choosing an area and for placing a pin open there too, once the app knows where you are. Before, they opened on central Manchester until you tapped "Go to my location", which the owner found wrong as well. An area you chose comes first.
- The app reads the phone's location only while a screen that uses it is open, and never saves it.
- The app explains why in one line before the phone asks, and only on a screen where the answer helps.
- Close up, the map shows the UK places around the part you look at. They come from our own server, as whole map squares, and it doesn't log which ones.
- Finding a town or postcode is in [The phone finds towns and postcodes by itself](2026-12-24-the-phone-finds-towns-and-postcodes-by-itself.md), which replaced "There is no address or town search" the same day.

## Why

People open the map to see what's around them, and expect it to work like the maps they know. The cost is that OpenFreeMap, which serves the map's pictures, can see roughly where someone is each time they open it. It gets no name or account with that.

## Rejected

- **Going there only on a tap.** More private, but the owner found it wrong that the map didn't open around them.
- **Names of places from the map's own data.** They wouldn't match the places you can log, and tapping one would lead nowhere.
- **An outside address or town search.** It would see everything people type, and add a provider that could cut us off.
