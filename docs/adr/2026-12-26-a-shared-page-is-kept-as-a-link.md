# A shared page is kept as a link, and only Google Maps' short links are followed

## Decision

- Sharing something from another app to TasteDiary opens "Add a place to try". Text as short as a name goes in the search, and so does a name that a maps app wrote in its own link. A place from a maps app is filled in when exactly one real place fits its name and pin. The person still taps Save, and can change it. Otherwise they pick the real place from the usual search, or add it by hand.
- The app never opens or fetches the shared page. It opens only when the person taps "Where I saw this", over the app.
- One exception, since 26 December 2026: a short link from Google Maps names nothing, so the phone asks Google where it leads. It sends no cookies, stops at Google's first answer, and never goes through our server. Google sees the link and the internet address. The code is in `app/src/maps-link.ts`.
- Links made on the web hold a pin. Those that the Google Maps app shares hold only a name and an address, so the phone finds the postcode in the list that comes with the app, and tells places apart by the number in the street.
- Apple Maps shares a short link too, but attaches the place with it. Our part in the share sheet reads its name and position there, so nobody is asked.
- The title that another app gives beside a link goes in the search. Our plugin adds this and the line above to Expo's part, and stops the build if Expo's code changes.
- The share sheet offers TasteDiary for anything with a page or words in it. Photos and files that come with them are left behind.
- The link is an optional field, `link`, on a place to try. It must be `http` or `https` and at most 2,000 characters. It syncs like the note, and it goes when the place becomes a visit, as the note does.
- Only its owner ever gets it. `forOthers` on the server names what a list shows, and the link isn't there.
- `expo-sharing` makes the part that runs in the iPhone's share sheet. `app/plugins/share-from-other-apps.js` gives it our name and Apple's privacy list. It leaves what was shared in an App Group, which only our two parts can read, then opens the app. The app reads it once and clears it.

## Why

People hear about places in other apps. Without this they had to remember the place, open TasteDiary and search.

Reading the page would tell that website that the person saved it, and from where. A link rarely names the place cleanly anyway, so a person has to confirm it.

People who share a place from Google Maps have already said which one they mean. Searching for it again felt broken, and Google already knows what they were looking at.

## Rejected

- **Expo's `useIncomingShare`.** It fetches the page to find out what it is. We read the raw text and link with `getSharedPayloads` instead.
- **Saving inside the share sheet, without opening the app.** That part would need its own copy of the search and of the diary's database.
- **Guessing the place and saving it.** A wrong guess is worse than one more tap. Filling it in is different: its name and address are on the screen before anything is saved.
- **Asking Google from our server.** We would then hear which places people look at.

## The cost

- Apple wants a second identifier, an App Group and a second profile. See [TestFlight](../testflight.md).
- Not every app gives a title, and a title isn't always a place's name. The search then starts empty, or needs changing.
- `expo-sharing` calls this part experimental. It opens our app in a way that Apple discourages but has let through. If that stops working, what was shared waits on the phone until the app is next opened.
