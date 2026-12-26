# The app with a very large diary

How quick the app is after years of use, how to measure it again, and what to keep it under.

## The diary

All of it is made up, and the same each time: 5,000 visits to 1,350 places, 150 more places to try, and 14,998 photos. Most places are in Manchester and the rest in four other cities. One place has 106 visits. The photos are copies of four made-up pictures of about 400 KB, so reading them from the phone is as slow as in life, but the pictures repeat.

An account holds 5,000 photos, so signing in on a new phone brings back every visit but only 5,000 of these photos.

## Measuring

```
app/simulator/big-diary/run.sh
```

It takes about ten minutes, once `build.sh` has built the app. Close other work first: a busy Mac can double the times. How busy it was is in the results.

It takes the release build that `app/simulator/build.sh` makes, packs the app's code again with a measuring part around it, and opens it on a simulated iPhone of its own, which it deletes afterwards. The account server is made up too, on this Mac. Nothing it adds is in a build for people. `entry.js` says what each step does.

## Numbers

From 26 December 2026, on an iPhone 17 with iOS 27.2 simulated on a Mac with an M4, while other work was running on it. In milliseconds unless it says otherwise, the middle one of three. The last two rows were measured when the Mac was quiet. "Frozen" is the longest time that the app couldn't answer a tap or draw. "Budget" is for the same Mac: over it, find out why before merging.

| Step | Done, before | Done, after | Frozen, before | Frozen, after | Budget, done |
|---|---:|---:|---:|---:|---:|
| Open the app, empty diary | 4,202 | 2,295 | 846 | 396 | 3,000 |
| Open the app, large diary | 5,400 | 2,688 | 2,890 | 403 | 3,500 |
| Scroll the diary, 12,000 points | no gaps | no gaps | 0 | 0 | no gaps |
| Open search | 860 | 882 | 267 | 250 | 1,200 |
| Type one letter in search | 1,440–1,873 | 187–675 | 1,456 | 165 | 800 |
| Open the map | 8,158 | 209 | 5,277 | 56 | 1,500 |
| Choose a kind on the map | 2,489 | 135 | 1,881 | 107 | 500 |
| Open the profile, 20 lists | 122 | 119 | 80 | 98 | 300 |
| Open a place with 106 visits | 663 | 660 | 347 | 327 | 1,000 |
| Save a visit | 231 | 240 | 179 | 194 | 400 |
| Look for something to send, with nothing new | 123 | 11 | 133 | 0 | 50 |
| Sign in on a new phone: every visit | 19,486 | 5,493 | 2,594 | 1,673 | 8,000 |
| Sign in on a new phone: photos in 20 seconds | 248 | 5,000 (all) | 86 | 64 | at least 2,000 |

Nothing changed in opening the app with an empty diary. The difference there is how busy the Mac was, so treat smaller differences elsewhere as noise.

The tests count work instead of time, so they give the same answer on any machine: how often every place is read for a page of changes, how often the list of photos is read for each photo, how many photos are looked for on a new phone, how often the diary is read for a search or when nothing waits, how many saved photos are opened as the app starts, and how many pins the map draws.

## What these numbers don't say

- **How long it takes on a real iPhone.** This Mac is faster than a mid-range iPhone, and nobody has measured one with a diary like this.
- **How a real touch or keyboard feels.** The steps call what a button or the keyboard would call, from inside the app.
- **How long a real connection takes.** The made-up server answers at once.
- **How quickly the map's own pictures arrive.** They come from OpenFreeMap, as they do in the app.

## What was changed

- **Signing in on a new phone.** Every visit looked through all the places again, and every photo was looked for in a folder that a new phone doesn't have. After each photo, the list of all that were waiting was read again.
- **Opening the app.** Clearing photos that nothing uses made a file of each saved photo, only to read its name.
- **Search.** Every letter prepared the text of the whole diary again.
- **The map.** Every place had a pin of its own, and each is a view that moves with the map. With more than 60 places, the best 60 in view and the chosen one have a pin. The others are small dots that open when tapped. A screen reader reads only the pins, so zoom in for the rest.
- **Looking for something to send** read the whole diary even when nothing waited.

## What was left alone

- **Signing in still keeps the app busy** until every visit is here, about five seconds in all. The visits show as they arrive.
- **Signing in again on a phone that has had photos** still looks for each photo.

- **Opening a place with a hundred visits** draws the photos of all of them at once. It is a third of a second here, and hardly anyone goes to one place that often.
- **Saving a visit** reads the whole diary again, a fifth of a second here.
- **A comment or a reaction** asks for the whole list again: six requests for a list of 1,000 places, one for up to 200. It doesn't freeze anything. Asking for only what changed needs a new answer from the server.
- **Photos arrive one at a time.** With a real connection, several at once would be quicker. That wasn't measured, because the made-up server has no delay.
- **There is one size of photo.** A smaller one for lists would save data, and needs the server and the app to change together.
- **A slow photo isn't cut off.** The time limit of 20 seconds ends when the server starts to answer. A photo that took 29 seconds to arrive was kept.
