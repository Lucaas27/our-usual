# A saved copy is one zip, and restoring it only adds

## Decision

- "Save a copy" makes one zip with everything a person has logged: a readable list, `tastediary.json`, and their photos. They choose where it goes. We never receive it.
- The list has its own version and field names, apart from the phone's database. Its fields never change meaning. A change that older apps would get wrong raises the version, and older apps then refuse the file.
- Restoring adds the visits and places to try that aren't on the phone. It never changes or deletes a visit that is there, even when the copy is newer. A restored visit takes its place out of "Want to try", as logging one does, and the app says so.
- Every file is checked against its checksum. A damaged list is refused, and a damaged photo is left out and counted.
- Photos go back as they are, because the app cleaned them before it first saved them. Remaking them would lose a little quality each time.
- The whole list is checked first. Everything is added in one step, or nothing is.
- A visit counts as copied only after the share sheet says the file went somewhere. Changing the visit undoes that. The clipboard and printing aren't offered, because nothing could be restored from them.
- The copy isn't encrypted, and the app says that it holds notes and names.

## Why

Visits live only on the phone, so a lost phone loses them all until accounts exist. A zip opens on any computer, so a copy is still useful without the app. Copies are kept for years and come back to a newer app, so they can't depend on how its database looks. Restoring is for a bad day: it must be impossible to make things worse with an old or damaged file.

The cost: restoring an old copy brings back visits deleted since, and doesn't bring back an earlier version of a changed one.

## Rejected

- **A copy of the database file.** Less code, but it ties every copy to one version of the app, and joining two databases is harder than reading a list.
- **Replacing everything with the copy.** One wrong tap would delete the visits logged since.
- **A password.** A forgotten one loses everything, which is what the copy should prevent.
- **Relying on iCloud Backup.** Not everyone has it on, and it restores only a whole phone.
