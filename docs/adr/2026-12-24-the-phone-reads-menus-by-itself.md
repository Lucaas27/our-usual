# The phone reads menus by itself

## Decision

- Someone can take or choose a photo of a menu, then tap what they had on it. The iPhone finds the words, with Apple's Vision. Nothing is sent, so it works without signal and costs nothing.
- The photo is deleted once the menu is closed or the dishes are added.
- The reader is a small module of our own, in `app/modules/menu-reader/`. It returns lines of words and where they are. Everything else, such as putting prices beside dishes, is in `app/src/menu.ts`, where tests can reach it.
- Any line can be tapped. The app doesn't guess which ones are dishes.
- The prices of the tapped dishes are added up only if the menu showed one for each. The total fills in the visit's price if it's empty.

## Why

The owner asked for something easier than typing dishes. At a new place there are no earlier dishes to suggest, but there is a menu.

## Rejected

- **A ready-made library.** Those found for Expo were small, and most had gone months without an update. Our own is about 60 lines of Swift.
- **A service or an AI model on our server.** It would read odd menus better, but cost money for each one, need a signal and see people's photos.
- **Apple's spelling correction.** It could change dishes that aren't in its dictionary.
