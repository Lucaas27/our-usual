# Some photos wait before strangers see them

## Decision

- A new account's photos stay out of public lists for its first three days, its profile photo too.
- A visit's photos leave public view once two different people have reported it, until we have looked. Someone's profile photo does once two people have reported them.
- Only people outside the list are affected. Those in it, and lists for chosen people, see everything.
- The server decides, in `whyPhotosWait` in `server/src/safety.ts`. It tells only their author why, and the app says so under the photos.

## Why

A photo is where the worst would be, and nobody sees it before strangers do. Apple's guideline 1.2 asks for a way to filter what is posted. Waiting takes away most of the gain from making an account just to upset people, and two reports act while we sleep. Neither needs anyone to look at photos that were never reported.

One report isn't enough, because one person could then hide anyone's photos. Two people who agree still can, until we look.

## Rejected

- **Checking photos with an outside service.** It would send people's photos to another company. A day later we [decided to](2026-12-26-a-computer-checks-shared-photos.md) after all, beside what is here.
- **Hiding the whole visit.** Its words are softened already, and a comment about it would vanish too.
- **Checking photos in private lists.** People who know each other are left alone, as with words.
