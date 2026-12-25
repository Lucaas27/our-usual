# A download is a copy to keep, not a backup

Adds to "The account is the backup", which still holds. The owner agreed to it on 25 December 2026.

## Decision

- "Download my diary" in Settings makes one zip with every visit, place to try and photo on the phone, and the person's own lists. It needs no account. They choose where it goes, and we never receive it.
- The app never reads one back, and says so. The account is still the only way to bring a diary to another phone.
- The zip holds a page that opens in any browser, the photos under names that make sense by themselves, and `tastediary.json` for moving elsewhere. The fields of that file never change meaning.
- It is built from the person's own records. Nothing that others wrote, took or are called goes in. From what the phone keeps about lists, it takes only the names of the person's own, and who those are for. A visit in someone else's list doesn't say so.
- The names of who someone was with do go in. They typed them as notes on their own visits, and a copy without them wouldn't be their diary. The app says so before it makes the file.
- Photos that aren't on the phone are counted before the file is made, on the page and in `tastediary.json`. The rest is still made.
- Photos are read and written one at a time. We write the zip ourselves, unsqueezed, in `app/src/zip.ts`. Photos hardly shrink, and nothing already in the app makes zips.
- The file is deleted when the share sheet closes without sending it, and otherwise five minutes later. Opening the app and signing out clear it too.

## Why

People have a right to a copy of their information, and it is the first thing a careful person asks before trusting an app with years of meals.

The old "Save a copy" was removed because it was a second kind of backup: people had to remember to make it, and it was missing on the day they needed it. Nothing depends on this one. There is no reminder, no note of when it was last made, and no restoring to keep working for years. That is also why it doesn't use `in_copy` and `last_copy`, which stay unused.

## Rejected

- **Restoring from it.** That would be the second backup again.
- **Fetching missing photos first.** The file would then need signal, and could take many minutes.
- **Photos inside the page.** One file is simpler to open, but hundreds of photos would make it too big for a browser.
- **A password.** A forgotten one would lose the copy. The app says that it holds private notes instead.

## The cost

- What someone wrote in lists, their comments and reactions, is only on the server, so it isn't in the file. Anyone who asks us for everything still needs an answer by hand.
- While it is being made, the phone needs room for every photo twice. A zip of this kind stops at 4 GB, about twice what a full account's photos take. Past that, the app says the file wasn't made.
