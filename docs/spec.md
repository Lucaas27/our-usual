# TasteDiary: product spec, first version

Status: approved by the owner on 23 December 2026. The part on sharing was rewritten on 24 December 2026, after the owner asked for lists that are public or for chosen people, with comments and reviews. "TasteDiary" is the working name, chosen by the owner the same day. It was "Our Usual" before.

## What it is

A beautiful, quick mobile app for logging the places you eat and drink, what you had and what you thought, so you can remember the good ones and decide where to go next.

**The promise:** log a visit in under 20 seconds, and pick your next place in under a minute.

**The loop:** go somewhere → log it → your favourites get better → open the app to choose the next one.

## Who it's for

People who enjoy eating and drinking out and want their own record, not strangers' reviews. It's complete for one person. Sharing with friends is optional, and reviews come only from people you invite. The first users are the owner and one other person.

## The first version

### 1. Diary (the first screen)

- Two tabs: **Been** and **Want to try**.
- Your latest visit, the first place by rating or "Where next?" fills the top of the screen, and the two tabs sit either side of its score. It is in the list below as well, with its photo.
- **Been** opens on **Latest**: every visit by date, newest first and grouped by month, each on its own card with its photo (or the drawing for its kind of place), what you had, who with and the note.
- **Rating** shows each place once, with your best photo, score and last visit. The highest score comes first, and tapping it again puts the lowest first.
- **Month** is a calendar with your photos on the days you went out. A day with several visits shows how many. Tap a day to see its visits. The arrows or a swipe change the month, back to any month and up to this one. Places to try have no day, so that tab has no Month.
- **Search**, at the top right, finds visits and places to try by place, kind, dish, person or note. It ignores capitals and accents, and runs on the phone. Visits with a dish you loved that matches come first.
- Later: sort by nearest, and filter by kind and "good for".
- **Kinds:** coffee, restaurant, pub or bar, bakery or dessert, and takeaway or street food. The app fills this in when it can, and you can change it.
- The menu at the bottom has Diary, Discover, Taste and Profile. **Discover** has two tabs, My lists and Public lists, and opens on the one you used last. An amber dot on it means something new in your lists. In the middle of the menu, a **+** logs a visit from any of the four.
- **Near you now:** if location is already allowed and somewhere you want to try is within about 15 minutes' walk, one line at the top of the diary says so and opens it. You can hide it for the day. It never asks for location, and there is no notification.
- A List / Month / Map switch sits at the top left of the diary. The map shows score pins, and a different pin for "want to try". Under it is the chosen place, with its last visit.
- **Other places on the map:** the map opens where you are, if you allow location. Close up, it also shows the real places around, with their names. Tap one to log a visit there or save it to try. A row of buttons shows only one kind of place, yours and others alike, until you tap it again or leave the map.
- **Finding somewhere on the map:** type a town, an area, a postcode or a place's name, and the map goes there. A pin marks a full postcode. Towns and postcodes are found on the phone, without signal. The search in the list and calendar looks through your diary instead.

- **Save from any app:** share a page, a link or a name to TasteDiary from another app, and "Add a place to try" opens with it. A place shared from a maps app is already filled in when only one real place fits its name and its pin or address. Otherwise its name, or the title of the page, is in the search, and you pick the real place or add it by hand. Its page then has "Where I saw this", which opens the link. The app never opens it by itself, and only you see it. One exception: Google Maps shares a short link that names nothing, so your phone asks Google which place it is.

### 2. Log a visit

- **Needed:** the place and a score from 1 to 10. After a whole number you can add one decimal, such as 9.2.
- **Optional, on the same screen:** photos (up to 6), what you had (tap a dish that you, people in your lists, or at least two people in public lists had there before, tap it on a photo of the menu, or type it), how each dish was, price, the date, who you were with, and a note for future you.
- **Rating a dish:** tapping a dish asks "How was it?": Loved it, OK or Not again. You can also add it without a rating, and tapping outside adds nothing. A small symbol on the dish shows its rating. Its name opens the question again, and its × takes the dish off. "Tap a dish to rate it" shows only while one has no rating. Dishes added several at once from a menu aren't asked about one by one.
- The date starts as today. It can be any earlier day, never one still to come.
- People are only names. You type a name once, and it's offered again, most recent first. The app never reads your contacts.
- "Good for" tags (a date, a group, a quick bite, working, a special occasion) come later, with the filters.
- The app suggests places near you. You can also search by name, or add one by hand with a name and a pin.
- If the signal drops, the visit is kept on the phone and tried again later. Nothing shows for the first three days, because it nearly always mends itself. After that, a card on the profile says that it isn't backed up yet.
- An account holds up to 10,000 visits and places to try, and 5,000 photos. When it is full, the diary still works on the phone, and a card on the profile says what isn't backed up. One person can put up to 500 of them in a list.

### 3. Place page

- Photos, score, address, small map and a button that opens Google Maps, or Apple Maps on a phone without it.
- Your first and last visit.
- **Order again**, **Not again** and **Also had**: your dishes there, by your latest rating of each. Earlier ratings show below it. Until you rate something, it shows what you ordered most.
- Each dish of a visit shows its rating, or **Rate** if it has none, for old visits too. A tap saves it at once.
- Every visit, newest first, on a timeline with the time between them: what you had, who with, price, note and photos.
- In a shared list of two, both scores are shown side by side: "You 9, Sam 6". With three or more, the second one is the group's average. It includes your score, and each person counts once. A small badge on each says whose it is, because colour alone doesn't: the person's photo or initial, or a people icon for the average. Screen readers say it in words. This page also shows everyone's own score.
- If you haven't been to a place in a shared list, a "+" takes the place of your score, to add your review.
- A button to log another visit.
- Each visit can be changed: everything except its place.
- A visit can be deleted from the screen where you change it, after you confirm. It goes for good, with its photos. A place with no visits left comes off "Been".

### 4. Lists and sharing

**Lists**

- Everything you log goes in **My diary**, which only you ever see. A list is a choice of visits and places to try from it, such as "Us" or "Best flat whites". One visit can be in several lists, or in none.
- A visit is shared only when you put it in a list. The visit form offers your lists, and none is ticked for you. With more than five, it offers the three you used last, and a sheet to find any other by its name or by who is in it.
- **My lists**, under Discover, puts the ones with something new first, then those you used last. With more than ten, it has a search, and buttons for yours and those shared with you.

**Who can see a list.** Its owner chooses, and can change it at any time:

| Choice | Who can look | Who can take part |
|---|---|---|
| Only me | You | You |
| People I choose | People you invited, up to 10 | The same people |
| Public | Anyone signed in to the app | You and the people you invited |

- **Inviting someone new:** the app makes a link, and you send it with WhatsApp, Messages or anything else on your phone. It works for one person, once, within 14 days. The app says how many links nobody has used yet, and can stop them all at once. Making the list "Only me", or removing someone, stops them too.
- **While making a list,** you can invite people straight away. The first invitation saves the list.
- **Opening the link:** they see who invited them and to which list, sign in if they haven't, then join or say no. On an iPhone with the app, the link opens it straight away. Without the app, the link opens a web page that says how to get it.
- **People you know:** anyone you share a list with now can be invited to another with one tap. The invitation waits in their lists until they accept it or say no.
- The app never reads your contacts, and nobody can look you up.
- **Public lists** are found by town and kind of place, under **Discover** in the menu. They also show on your profile. Lists with places that several people have been to, and lists that people outside them reacted to, come first. Anyone signed in can look, save a place to try, comment and react. Only the owner and the people they invite can add visits.
- **People outside a public list see the month of each visit,** such as "December 2026", and never the day. The people in the list see the day.
- **Going public is each person's own choice.** The owner is asked first, and told how many shared notes anyone could then read. Everyone else in the list stays hidden, with their visits, name and photo, until they say yes. They can change their mind, and are asked again if the list is made public a second time. Someone invited to a list that is already public is told before they join that everyone will see what they add, so they aren't asked again.
- Everyone sees the comments and reactions on a public list, with the name and photo of whoever left them. What was said while the list was private stays between the people in it. So do places to try.
- When a list stops being public, what people outside it said there is hidden from everyone. It comes back if the list is public again.
- One person who isn't in the list can leave up to 20 comments on a visit.
- Making a list private, or removing someone, works straight away.
- **"Only me" pauses a list that others are in.** You see only what you put in it, and it goes from their phones. Everyone stays in it, and what they put in it comes back if you share it again.

**Doing it together.** People who take part in a list can:

- add their own visits and places to try
- review a place someone else added, starting from "I've been too", with the place already filled in
- comment on a visit, and react to it with one tap: 😋 🔥 😂 👀. Comments stay folded away until you tap the visit.
- decide together: tap the star, **Interested**, on any place to try that they would go to. Whoever adds a place counts as interested straight away, and can tap the star to take that back. "Want to try" can then show only the places both of two people are interested in. With more people it shows who and how many, most first. Only the people in the list see this, also when it is public, and nobody is notified.
- see how their tastes compare with one other person's: how many places they agree on, up to three biggest disagreements, and places the other loved (8 or more) that they haven't reviewed in the list, each with a button to save it to "Want to try". Two people agree when their scores are no more than 1 point apart. It takes three places that both reviewed, and uses only what is in that list.
- see what's new from the others since they last looked.

You can change or delete only your own visits and comments. A list's owner can take any visit or comment out of the list. That is for good: whoever's visit it was can't put it back in that list.

**What others see:** the place, score, date, dishes and photos. **Never** what you paid, who you were with or how you rated a dish. A visit's note is private too, unless you switch on **Share this note** for that visit. The switch shows once the visit has a note and is in a list.

**Someone's profile:** tap a person to see their name, photo and the lists you're allowed to see. You can open the profile of anyone you share a list with, or whose public list you're looking at. If they show themselves in a public list, it also says the month they joined.

### 5. Taste

What your diary says about you. The phone works it out from your own visits, and only you see it.

- It needs five visits. Before that, the page says how many are to go.
- It opens on the latest year with at least five visits. With visits in more than one year, you can pick another, or all time.
- **At the top:** the score you give on average, how many visits, and how many places were new to you.
- **Dishes you love:** up to three you marked as loved, those you had most often first. A dish you have since rated lower isn't one of them. It is hidden while there are none.
- **Your habits:** the place you go back to most, the kind of place you go out to most, and who is with you most often.
- **A year in meals:** a picture for each month up to now, with the best photo from it and how many visits. The busiest month stands out, unless more than two share it. A month opens in the diary's calendar. Below it is how many visits were to each kind of place.
- **Where you’ve been:** a circle for each town on a map that doesn't move, with how many places. Towns too close to tell apart share one. Below it are the towns with the best place in each, five at first. A town opens on the diary's map.
- A town is the biggest one whose area a place is in, so Soho counts as London. A place abroad, or one with no position, isn't in a town, and the page says how many there are.

### 6. Account and settings

- **One page to sign in or sign up,** with Apple or Google. There are no passwords. The first time, it makes an account; after that, it opens the one you have.
- **The Terms and Conditions** come first for a new account: one screen to accept them and say that you are 13 or over. Accounts from before them are asked once. Saying no keeps the diary and private lists as they are, and only stops things in public.
- **A new account** then asks what to call you, filled in from Apple or Google if they share it, and you can add a photo. Only you see them until you share a list.
- **Your profile** shows your name, photo and totals, your three best-scored places, your lists, and the people you share them with.
- **Settings,** a button on the profile, has your name and photo, dark mode, a switch for each kind of notification, a way to download your diary, a form for writing to us, the Terms and Conditions, the privacy policy, a page of help and safety, the map and data credits, the app's version, the devices you're signed in on, with a way to sign out any of them, signing out and, at the foot of the page, deleting your account.
- An account opens with the one that made it, Apple or Google. Using the other one makes a new account. Accounts are never joined by matching email addresses. We don't store your email address.
- Signing in is offered on first opening and from the profile button, and "Not now" is always there. Without an account the app works as before, but only on that phone, and it says so.
- Once you're signed in, visits, places to try and photos save to your account by themselves. Logging never waits for a signal: what couldn't be sent is sent later. Signing out warns you if anything is still waiting.
- **On a new phone,** sign in and everything comes back: visits first, so you can use the app straight away, then photos.
- Signing in on a phone that already has visits adds them to the account. Nothing is lost on either side.
- The same visit changed on two phones keeps the latest change. A visit deleted on one phone goes from the others.
- The names of who you were with are stored in your account so they can come back. Only you see them, and they are never in shared links.
- **Download my diary** makes one file with every visit, place to try and photo on the phone, and your own lists. It needs no account, and holds nothing that others wrote. It is a copy to keep, and the app can't read it back in.
- Signing out takes your diary off that phone and leaves it in your account. If something hasn't been saved yet, the app says so first.
- Delete your account from inside the app. It erases your visits and photos from the account and the phone, for good.
- One switch in Settings chooses between dark and light. It starts dark, and the phone remembers the choice.
- **The app never sends you out of it for a web page.** The Terms and Conditions, the privacy policy and the pages behind the credits open over it. Only what you ask to open elsewhere does, such as a place in your maps app or an update in TestFlight.

### Location

- The app explains in one line why it wants your location, then the phone asks.
- It's used only to suggest and sort places, to show you on the map, to open the diary's map where you are, and to say when a place you want to try is near. We don't store where you are.
- If you refuse, everything still works by searching for a name, and the map opens on central Manchester.

### Rules

- A place's score for one person is the average of that person's visits.
- A shared list is sorted by the average of its members' scores, so frequent visitors don't count more.
- Logging a visit removes the place from "Want to try".
- Hidden location details are removed from photos before they leave the phone.
- The iPhone reads a menu by itself. The photo of it is deleted straight after, and never sent.

### When things go wrong

- Every screen has loading, empty, error and offline versions.
- An empty list invites you to log your first place, not just "nothing here".
- If the map can't load, the list still works.

## Where the data comes from

| Need | Source | Cost | What to know |
|---|---|---|---|
| Visits, scores, photos | You | Free | The heart of the app. No outside provider can take it away. |
| Names, addresses and locations of places | Our own copy of Overture Maps places, refreshed monthly | Free, no key | Open licences that allow commercial use with a credit (CDLA Permissive 2.0, Apache 2.0 and CC0, depending on the record). The whole UK, about 390,000 food and drink places, from day one. |
| Filling gaps | Food Standards Agency food hygiene register | Free, no key | Open Government Licence. About 254,000 UK places, of which 89% have a location. We don't show hygiene ratings. |
| Anything still missing | You add it by hand | Free | A name and a pin. It takes a few seconds. |
| Map | OpenFreeMap, drawn with MapLibre | Free, no key | Commercial use is allowed. A credit is required, and there's no uptime guarantee. |
| Server, sign-in, database, photos | Cloudflare, free plan | Free at first | 10 GB of photos, 5 GB of data (500 MB per database), 100,000 requests and 100,000 database row writes a day. The next plan starts at $5 a month. |

### Where each thing is kept

| What | Where | Who can see it |
|---|---|---|
| Accounts, lists, visits, scores, notes | Database (Cloudflare D1) | Only the people you let see it. Our server checks every request. |
| Photos | Private file storage (Cloudflare R2, `photos`) | The same people, through our server. A public list shows its photos to anyone signed in until it's made private. |
| UK places | Read-only files (Cloudflare R2, `places`), one per map square | Everyone. It's public data. |

- The phone downloads only the squares near you or near the town you choose, and keeps them for poor signal.
- A visit saves the place's name, address and location with it, so your history stays even if the place closes or leaves the public data.
- A monthly job builds new place files, checks them, then swaps them in. The last good copy is kept.

OpenStreetMap is used for the map only. Its place data would bring share-alike rules, and its free public search services forbid or discourage use inside apps.

## Look and feel

- Build to the approved mockups in `design/`. Real photos replace the drawings.
- Photos in shared lists open whole. Swipe for the next, and pinch to look closer.
- A place with no photo shows the drawing for its kind, gently moving at the top of a screen and still in lists. Nothing moves for someone who has Reduce Motion on.
- Clean and calm, with your photos as the main colour. Scores sit in small cups: blue for you, amber for the other person.
- One main action per screen, with touch targets of at least 44 pt.
- Works with larger text sizes and screen readers.

## Left out

**Not planned for the first version:** following, searching for people, reviews from strangers, AI suggestions, ads, payments, table booking and accounts for businesses.

**Later, if wanted:** Android testing, sign-in by email, home cooking, a yearly summary, importing from Google Maps, and App Store launch.

### Staying safe

Apple requires these of any app where people see each other's words. The owner asked for them on 24 December 2026.

- **Blocking** works both ways. Neither sees the other's lists, visits, comments, reactions or profile. They leave each other's lists, with everything they added there. In someone else's list both stay, without seeing each other. Whoever is blocked isn't told. Unblocking puts nobody back into a list.
- **Reporting** works for a comment, a visit, a place to try, a list's name or a person. It hides that comment, visit or place from whoever reported it, at once. There are five reasons, with "A child may be in danger" first, and room to add something. `docs/safety.md` says how reports are looked at. The app promises that we look within 3 to 5 business days, says what can happen and names places that help. Whoever reports can block the person in the same step.
- **We can suspend or ban someone.** Nobody else then sees what they shared, and they see nothing of others. Their diary still works and saves, and they can delete their account. The app tells them.
- **Some photos wait** before people outside a public list see them: all of an account's in its first three days, and those that two different people reported, until we have looked. The people in the list see them all the same, and the app tells their author why.
- **The worst swear words lose a letter** in public lists, as in "shi*", and slurs lose nearly all of theirs. Nothing is turned down. Lists for chosen people, and names of places and dishes, stay as written.

## Done when

1. The app is installed on two phones and works away from the computer.
2. A visit with a place, score and one photo can be logged in under 20 seconds.
3. One person can use everything except sharing without inviting anyone.
4. Two people can add to the same list and see each other's scores.
5. Someone who isn't in a public list can find and open it, and can't once it's made private.
6. Nobody can see a private list, or its photos, by guessing an address. A test proves this.
7. A visit logged without signal is saved once the signal returns.
8. Deleting an account removes its visits and photos.
9. No secret key is in the app, the repository or its history.

## Decisions Claude made for you

Change any of these by number.

1. **Scores go from 1 to 10, with one decimal if you want it.** A whole number is one tap. The owner asked for decimals on 23 December 2026.
2. **Only the place and score are needed.** Everything else is optional, to keep logging quick.
3. **Each dish has a rating of its own, separate from the score.** A place can be a 9 with one dish you wouldn't order again. It replaced "Would you go back?" on 26 December 2026, which said less than the score already does. Only you see your ratings.
4. **A visit can be in several lists, or in none.** It always stays in your diary. Changed on 24 December 2026: one list each would mean logging a meal twice to share it with two groups.
5. **Everything is private until you share it,** one visit at a time.
6. **Nobody else ever sees prices or who you were with, and a note only if you share it.** Notes start private, because they are written to yourself. Changed on 24 December 2026: the owner found that a list without notes leaves out what someone thought.
7. **Up to 10 people can take part in a list.** On a public list, everyone else can look, comment and react, but not add visits. The owner asked for this on 24 December 2026.
8. **An account is optional but offered first.** It is what brings everything back on a new phone. Apple also expects an app that works without an account not to demand one.
9. **Sign in with Apple or Google.** No passwords to handle. The owner asked for Google on 24 December 2026.
10. **iPhone first.** The code will also support Android, but we won't test it yet.
11. **The whole UK from day one.** Search covers what's near you or a town you choose, not the whole country by name. You can add a place by hand anywhere.
12. **Our own copy of Overture Maps places, with the food hygiene register for gaps,** so search is quick and no provider can cut it off. See `docs/place-data.md` for the test.
13. **Expo and React Native for the app, Cloudflare for the rest.** Chosen by the owner over Supabase.
14. **For you and your testers only,** not the public store yet.
15. **`sidequest-v3` is parked, not deleted.**
16. **All food and drink, not only coffee.** Decided by the owner. Five simple kinds, one per place.
17. **Two releases.** First lists for chosen people, with reviews, comments, reactions and what's new. Then public lists and profiles. The owner chose browsing inside the app over a web page for each list on 24 December 2026.

## Still open

1. The final name. "TasteDiary" is the front-runner. Before a public launch, check trade marks: Google Play already has a recipe app called "Taste Diary: Recipe Book", and nobody has searched the UK register yet.
2. How it might earn money. One idea: free for your own log, and a small yearly fee for extras such as unlimited photos and shared lists. We decide after two people have used it for a month.
