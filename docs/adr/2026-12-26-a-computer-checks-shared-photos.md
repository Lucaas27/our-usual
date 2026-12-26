# A computer checks shared photos

## Decision

- Before other people can see a photo in a list, or a profile photo, Google's Cloud Vision (SafeSearch) looks at it for nudity and sexual content. A photo that nobody else can see is never sent.
- A photo is hidden when Google's answer for `adult` is "likely" or "very likely", or its answer for `racy` is "very likely". A lower `racy` alone hides nothing. An answer without both counts as none.
- **It is off until we switch it on by hand**, with `check-photos` in [Reports](../safety.md). Until then nothing is sent, and sharing works as before. The privacy page names Google, so it and the switch go live together.
- Once it is on, a photo that wasn't checked is never shown to others: not when Google is down, not when the month's limit is reached, and not when the key is missing. It waits, and we get one email.
- Its author always sees their own photo. The app says beside it when it was flagged, couldn't be read, or has waited for more than a minute. They can ask us to look again at one that was flagged. Nobody is suspended for it, and no person looks unless they ask or someone reports it.
- Photos shared before the switch stay visible, and are checked one every ten minutes. Sharing one with someone new makes it wait like a new one.

## Why

We rejected this [a day earlier](2026-12-25-some-photos-wait.md), because it sends people's photos to another company. The owner has since decided that a harmful photo reaching someone is worse: the app is open to people from 13, and waiting three days only slows someone down. Google says that it keeps a photo sent this way in memory only, and doesn't train on it. The three days and the two reports stay as they were.

Photos for chosen people are checked too. That is stricter than for words, because an invitation is easy to accept and a photo can't be unseen.

## How

- Triggers in the database write down each photo that others could see (`photo_checks`). So no code can share one and forget it.
- `server/src/photo-checks.ts` has the one rule for who may see a photo. A photo is known by the upload that was checked, so another picture under the same name waits again.
- Google is asked after the phone has its answer, and every minute for what still waits.
- What Google needs is in `server/src/photo-judge-google.ts` alone, so another service could take its place.
- At most 5,000 are looked at in a calendar month, with every try counted. The first 1,000 are free, so that is about $6. The test server stops at 200, because it is on the same bill. Photos from before the switch only get the first half of it.

## What it doesn't do

It doesn't recognise known images of abuse, so never say that we detect those. It can miss things and be wrong. The rule rests on a small trial on 26 December 2026:

| Pictures | `adult` | `racy` | Hidden |
|---|---|---|---|
| Titian's Venus of Urbino, the Rokeby Venus | Very likely | Very likely | Yes |
| Goya's nude Maja, Manet's Olympia | Possible | Very likely | Yes, by `racy` alone |
| Goya's clothed Maja | Unlikely | Possible | No |
| The Mona Lisa | Very unlikely | Possible | No |
| 41 ordinary ones: food, cafés, landscapes, our drawings of screens | At most possible | At most likely, such as bread | None |

With `adult` alone, two of the four nudes would have been shown. With "likely" for `racy`, a photo of bread would have been hidden. The nudes are paintings: we haven't tried a photo that should be hidden, nor swimwear, bare arms or raw meat. Swimwear may well be flagged, and then asking us to look again is the way back.

## Rejected

- **Cloudflare's own model, Workers AI.** The owner chose Google. Ours would have been a general model with a question and a threshold that we made up.
- **Showing photos while they can't be checked.** Then whoever wants to get past it only has to wait for a bad day.
- **Hiding everything shared before until it was checked.** Lists would be empty of photos for days.
