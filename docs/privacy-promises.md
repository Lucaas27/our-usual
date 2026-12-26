# Privacy promises

Each promise on the privacy page (`server/src/privacy-page.ts`), and the code, setting or habit that keeps it true. Before you change one of those, change the page, with its date. Lucas approves the words. Then update this list and `server/test/privacy-page.test.ts`.

Read all of it before launch, and whenever a new company, a paid plan or a new kind of log comes in.

## What we keep

| The page says | It rests on |
|---|---|
| No email address, and never a password | `server/src/identity.ts` reads only the provider's code for a person. `sign_ins` has no other column for it |
| When they accepted the Terms and Conditions, and which version | `/me/rules` in `server/src/accounts.ts`, and `rules_version` and `rules_accepted_at` in `people` |
| Your phone's code for notifications goes when they are all off, or on signing out | `server/src/notices.ts`, and `devices`, which goes with the session |
| The model of each signed-in device and the day it was last used, until it signs out or a year without use | `model` and `last_used_at` in `sessions`. `modelOf` in `server/src/signed-in.ts` takes the model and nothing else, never the name someone gave their phone |
| How many notifications each person's activity sends someone, for a day | `notice_counts`, `mostFromOne`, `mostToOne` and `forgetCounts` in `server/src/notices.ts`. It keeps who, whom and a number, never what was said, and deletes earlier days |
| Unused invitation links, as scrambled codes, for one person once and 14 days, up to 20 per list | `list_links` stores only `code_hash`; `linkLasts` and `mostLinks` in `server/src/lists.ts` set the limits |
| That we stopped someone, and when | `suspensions`. Only `server/src/safety-actions.ts` writes there, for the owner's page and the commands |
| A report keeps the words, and what others could see of a visit or profile with its photos | `keepWhatItIsAbout` in `server/src/reports.ts`, through `forOthers`. A new field that others can see is then kept too |
| Two things a computer decides. The first is the photo check, in the rows below. The second is which photos wait. Three days, two people, until a person has looked | `whyPhotosWait`, `newFor` and `enoughReports` in `server/src/safety.ts`. Anything else that is decided about a person by itself needs a sentence first |
| Shared photos and profile photos are checked for nudity and sexual content before others see them, and a flagged one stays hidden. Older ones show until their turn | Only true while `check-photos` is on: see "Switching it on" in `docs/safety.md`. The triggers in migration `0024_photo_checks.sql` and the rule in `server/src/photo-checks.ts`. A private photo gets no row, so it is never sent |
| Google does the check, gets only the photo, doesn't store it or train on it, and may do it outside the UK | `server/src/photo-judge-google.ts` sends the file and nothing else, by the request that Google says stays in memory. Its [use of data](https://docs.cloud.google.com/vision/docs/data-usage) says the rest. It promises a place only for reading text |
| Someone can ask us to look again at a flagged photo | `app/src/ui/hidden-photo.tsx`, the contact form, and `show-photo` in `server/src/safety-actions.ts` |
| We keep the result of the check on each photo, and whether they asked us to look again | `state`, `said` and `asked_at` in `photo_checks`. The row goes with the photo, or with the account |
| No ads and no tracking, and nothing is sold | Habit: no advertising, measuring or crash-reporting service in `app/package.json` or on the server. Look at what a new library sends before adding it |

## Writing to us

| The page says | It rests on |
|---|---|
| The message, the email address, and the versions | `server/src/contact.ts` and `app/src/ui/contact-form.tsx` |
| Details of a problem only if they choose, and they see them first | `app/src/last-error.ts` never keeps an error's own words. The form shows the details above the button, and a switch leaves them out |
| Our server keeps no copy | `server/src/contact.ts` writes to no table, and logs only that sending failed |
| Messages go a year after the last one | Habit: nothing deletes them by itself. Clear the inbox at least once a year, or set a rule in it |

## Who can see it

| The page says | It rests on |
|---|---|
| Prices, who was there, how they rated each dish and unshared notes stay with the person | `forOthers` in `server/src/list-entries.ts` picks what others get, one field at a time. The link that a place to try was saved from isn't one of them |
| Someone's visits show in another person's public list only if they agree | `shown` in `list_people`, and `shownVisits` in `server/src/public-lists.ts` |
| People outside a public list see the month of each visit, not the day | `forOutsiders` in `server/src/public-lists.ts`. It also leaves out when a visit was added and when each reaction came, and lists and photos are put in order by month (`addedIn`). A comment still says when it was written. See [the decision](adr/2026-12-26-strangers-see-the-month-of-a-visit.md) |
| Name and photo show with a comment or reaction on a public list | `speakers` in `server/src/public-lists.ts` |
| People in a list see its places to try and who is interested in them, and nobody outside does | Lists hold a choice from each person's diary (`docs/adr/2026-12-24-a-list-is-a-choice-from-the-diary.md`). `server/src/public-lists.ts` shows no places to try |
| The month someone joined shows on their profile in public lists | `/public/people/:person` in `server/src/public-lists.ts`, only for someone shown in a public list. It sends the month and never the day |
| We look at entries only to act on a report, fix a problem or obey the law | Habit: `docs/safety.md`. Read only what the report is about |

## The phone

| The page says | It rests on |
|---|---|
| We don't store where someone is, and keep no record of the area they looked at | `app/src/search-area.ts` and `app/src/squares.ts` ask for a square of about 3 km. `invocationLogs`, `traces` and `issues` are off in `server/cloudflare.config.ts`. `/places` stays on an address where Cloudflare keeps no record of requests, so don't move it to our own domain or behind another service. The app asks there through `placesAddress` in `app/src/server.ts`, and `server/src/own-address.ts` refuses it anywhere else. The town of a search in public lists, and the place that dishes are suggested for, go in a body and never in an address |
| Hidden details, such as where a photo was taken, are removed | `preparePhoto` in `app/src/photos.ts` draws every photo again, and `clearOriginals` there deletes the copies iOS leaves, which still have them. Only the new file is saved or sent. Tried on 26 December 2026 with `expo-image-manipulator` 58.0.16, `expo-image-picker` 58.0.10 and a simulated iPhone on iOS 27.2: photos for a visit, for a profile and of a menu. No location, camera, date, name, caption or thumbnail was left. Do it again before launch and after each update of either library: see [Hidden details in photos](testflight.md#hidden-details-in-photos) |
| A place to try being near is worked out on the phone | `app/src/nearby.ts` compares saved places with the phone's position and sends nothing |
| Photos of menus are never sent | `app/src/menu.ts` and `app/modules/menu-reader/` read them on the phone |

## Other companies

| The page says | It rests on |
|---|---|
| Cloudflare stores everything in western Europe, and may handle some of it elsewhere | Where the database and the buckets were made. It can't be changed later, so choose it again for any new one. Don't make the sentence stronger |
| Cloudflare keeps the address asked for and the internet address, for up to 31 days | That is what it keeps for a name on our own domain. We can't switch it off, and never copy it anywhere. [Our own address](our-own-address.md) lists what each address says. Nothing that says where someone is, or lets someone in, may be in one. Look at the 31 days again if the plan changes |
| GitHub makes the nightly copy, holds it for a few minutes and deletes it | `server/backup.sh`, run by `.github/workflows/backup.yml`. It exports the database only, never the photos, removes its folder when it ends, and logs nothing about what is inside. Never keep the copy as a file of the run |
| OpenFreeMap sees an internet address and an area of the map, not who it is | `app/src/ui/map-style.ts`. Nothing about the person goes with those requests |
| Notifications name a person and a list, not what was said | `tell` in `server/src/notices.ts` |
| Nobody else gets anything | Habit: a new company goes on the page before it goes in the code |

## How long

| The page says | It rests on |
|---|---|
| Deleting an account removes everything straight away | `/me/delete` in `server/src/accounts.ts`. Every table about a person must go with their row in `people`, and every file must be under `people/<person>/`. The one exception is what the law makes us keep: the next line but three, and the one after it |
| Scrambled codes of a deleted account's phones, up to a year | `deleted_sessions`, `sessionLasts` in `server/src/signed-in.ts`, and `forgetDeleted`, which the live server runs three times a day |
| Nothing on the page yet: what we did about a report and when, for up to a year | `safety_log` holds an action, a time and the random ID of a report or photo check, never what was reported or whose it was. Triggers in migration `0025_owner_page.sql` delete it with the account, so the line above stays true |
| A banned person's scrambled sign-in, until the ban is lifted, and nothing for anyone else | `server/src/banned.ts` and its `BAN_KEY`. To lift it after they left: `let-back` in `docs/safety.md` |
| The copy of a reported visit or profile goes within a day | `clearHandled` in `server/src/reports.ts`, three times a day, 20 at a time |
| What we report to the National Crime Agency, for a year from the day it is sent, and the reference for five years, even if the account is deleted | `hold`, `sent` and `release` in `server/src/safety-actions.ts`, with the steps in `server/src/hold.ts`. `held_reports`, `held_things` and `held_files` point at no person, and the photos are under `held/`. `saveHeld` in `server/src/held.ts` copies them, and must run before any code deletes or replaces a file under `people/`. `clearHeld` lets go of it all. Holding anything for another reason needs a sentence first |
| A copy of an urgent report and the account's details, for up to 7 days, even if the account is deleted | `holdUrgent` in `server/src/held.ts`, which only `server/src/reports.ts` calls, for the reason "A child may be in danger". It takes nothing else the person did. `daysByItself` in `server/src/hold.ts` is 6, because `clearHeld` runs three times a day and may fail once. A second report counts for itself, never for longer |
| Safety copies, up to 30 days | The rules of the `tastediary-backups` bucket delete each after 29 days, and Cloudflare's own history of the database is no longer than 30. Photos are not copied |
| Records of errors, up to 7 days | How long Cloudflare keeps the server's logs. Nothing passed to `console.error` may hold someone's words or an address of the map. A request's own address may be added to a line, so `server/src/log.ts` logs nothing for those that hold an invitation or a place searched. Don't send logs anywhere else |

## What people can do

| The page says | It rests on |
|---|---|
| Download the diary, with its photos, in Settings | `app/src/download.ts` |
| Delete the account in Settings, or by writing to us | `app/src/app/settings.tsx`, and answering the inbox |
| An answer within a month | Habit: look at the inbox every few days |
| A complaint about privacy is confirmed within 30 days, looked into and answered | Habit: look at the inbox every few days, confirm each complaint on the day it is read, and write back with what was found |
| People say that they are 13 or over, and we don't ask for an age | `app/src/app/rules.tsx`. The server keeps only that the Terms and Conditions were accepted |
| We tell people in the app before a change that matters to them | Habit: nothing in the app does this by itself. Decide how each time the page changes |
