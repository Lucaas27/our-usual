# Your location is used only to pick map squares and draw a dot

## Decision

- The app reads the phone's location only while a screen that uses it is open, and never saves it. The only thing sent because of it is the request for the place files around it, to our own server, which doesn't log which ones.
- Maps never open at, or jump to, where you are. They show a dot, which the phone draws itself, and open on your saved places, the area you last chose or central Manchester.
- The app explains why in one line before the phone asks, and only on a screen where the answer helps.
- Without location, people choose an area by moving a map. There is no address or town search.

## Why

The map's pictures come from an outside server, which sees which part of the map is asked for. Opening a map where someone is would tell that server roughly where they are. Moving the map there themselves is their own choice.

## Rejected

- **Opening the map where you are.** Fewer swipes, but it sends an outside company your rough location each time.
- **An outside address or town search.** It would see everything people type, and add a provider that could cut us off.
