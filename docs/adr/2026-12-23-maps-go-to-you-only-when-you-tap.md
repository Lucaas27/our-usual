# Maps go to where you are only when you tap

## Decision

- The app reads the phone's location only while a screen that uses it is open, and never saves it. Without a tap, the only thing sent because of it is the request for the place files around it, to our own server, which doesn't log which ones.
- Maps never open at where you are, or go there by themselves. Tapping "Go to my location" moves the map there. The button shows only when location is already allowed, and never asks for it.
- Maps show a dot, which the phone draws itself, and open on your saved places, the area you last chose or central Manchester.
- The app explains why in one line before the phone asks, and only on a screen where the answer helps.
- Without location, people choose an area by moving a map. There is no address or town search.

## Why

The map's pictures come from an outside server, which sees which part of the map is asked for. Opening a map where someone is would tell that server roughly where they are. Moving the map there themselves, by hand or with the button, is their own choice. Without the button, placing a pin far from Manchester takes a lot of dragging.

## Rejected

- **Opening the map where you are.** Fewer swipes, but it sends an outside company your rough location each time.
- **An outside address or town search.** It would see everything people type, and add a provider that could cut us off.
