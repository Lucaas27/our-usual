# Photos are kept as small copies with nothing hidden inside

## Decision

- Every photo is made again as a smaller picture before it is stored, on the phone or anywhere else. Only the picture itself carries over: no location, time or camera details.
- The app never keeps the full-size original, including one taken with its own camera.
- Photos are files in the app's own storage. The database keeps only their names.
- A visit and its photos are saved together or not at all. Anything left by a visit that was never saved is cleared, except the photos of the one draft that is offered again if the app was ended.

## Why

The spec removes location before a photo leaves the phone. Doing it before storing means no later feature, such as sharing or backup, can leak it by forgetting a step. Small copies are still sharp across an iPhone's width, save quickly, and stretch the free photo storage much further. iOS moves the app's folder when the app updates, so a saved full path would stop working.

## Rejected

- **Clean the photo only when it is sent.** Every way out of the phone would have to remember to do it.
- **Remove the hidden details but keep the original file.** There are many places details can hide, and missing one leaks a location.
- **Keep photos inside the database.** It grows quickly and makes every read and copy slower.
