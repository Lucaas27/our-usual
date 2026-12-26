# Reports

The app promises that we look at every report as soon as possible. Reports wait in the `reports` table of the live database. The server emails us when a new one arrives, without what was said, and once a day while one has waited for two days or more. The table is what counts, because an email can go missing.

Everything below is a command, so nobody types SQL into the live database. Run them inside `server/`, after `export CLOUDFLARE_ACCOUNT_ID=…`. Each names the server, `test` or `live`, says what it will do, and waits for you to type `yes`. They are in `server/safety/commands.ts`, with tests.

## Look at new ones

```bash
npm run safety live reports
```

It shows what each comment, shared note or name said when it was reported, and the command to use next. A visit also shows its place, dishes and photos as they were, even if its author has changed or deleted it since. So does the photo of a person. To see one, give its address as `KEY`, and delete the file afterwards:

```bash
npx cf r2 objects get KEY --bucket-name photos > photo.jpg
```

The server lets go of these copies within a day of the report being closed, or at once when the account they are about is deleted. The test server never does, because nothing runs there by itself.

## Act on one

| Command | What it does |
|---|---|
| `npm run safety live delete-comment REPORT` | Deletes the comment, for good. |
| `npm run safety live take-out REPORT` | Takes the visit out of the list it was reported in, and out of any other that is public. What was said about it there is deleted. It stays in its author's own diary, but neither its author nor the list's owner can put it back in those lists. |
| `npm run safety live close REPORT` | Says that we looked, and changes nothing else. |

Each of these also closes every other report of the same thing.

Once two different people have reported a visit, its photos are hidden from everyone who isn't in the list. The same goes for someone's own photo once two people have reported them. They show again when the reports are closed. See [the decision](adr/2026-12-25-some-photos-wait.md).

Someone can report a thing after they left the list, or were removed or blocked, because otherwise whoever posted it could stop the report that way. The server can't check whether they ever saw it, so it takes every report about someone who has an account, up to 10 a day from one person. If the thing isn't in that list when the report arrives, the report says **Gone** and holds no words, photos or place: a visit that left a list is its author's alone again. It may have been deleted, or never have been there, so don't act on one such report alone. Look at the other reports about the same person, then close it.

Never edit someone's diary, and read only what the report is about.

## Stop someone

The list of reports names the person each is about, and how many there have been. These take that person's ID, and leave the reports waiting, so close those too.

| Command | What it does |
|---|---|
| `npm run safety live suspend PERSON` | Stops someone from sharing, until you lift it. |
| `npm run safety live ban PERSON` | The same, meant for good. The app tells them so. |
| `npm run safety live lift PERSON` | Undoes either. |

Nobody else sees anything they shared, and their lists close to everyone else in them. They see nothing of others either. Their diary still works, and they can take it with them or delete their account. The app tells them the next time it opens. When it is lifted, everything comes back as it is in their diary by then, so look at what they changed if that matters.

Someone suspended can delete their account and start again. Someone banned can't, as long as the server has its `BAN_KEY` (see "Secrets" in [the architecture](architecture.md)). When they delete it, the server keeps a scrambled code of how they signed in, and nothing else. If one of them should come back after all, `npm run safety live banned` shows those codes with the day each account was deleted, and `npm run safety live let-back SIGN-IN` removes one. Nothing says whose it was, so ask the person for the day. See [the decision](adr/2026-12-25-someone-suspended-keeps-their-diary.md).

## Photos that a computer hid

When this is on, Google looks at each photo before others can see it. See [the decision](adr/2026-12-26-a-computer-checks-shared-photos.md). It can be wrong, so someone whose photo was hidden can ask us to look again. Their message arrives like any other, and names the photo.

| Command | What it does |
|---|---|
| `npm run safety live photos` | Shows the photos someone asked about, with Google's answer and the `KEY` to see each. |
| `npm run safety live show-photo PHOTO` | Lets others see it. Only that very picture: another one in its place is checked again. |
| `npm run safety live keep-hidden PHOTO` | Leaves it hidden, and takes it off the list. |
| `npm run safety live check-photos on` | Starts checking. `off` stops it: what waits shows at once, and what was hidden stays hidden. |

Look only at a photo that someone asked about. Answer their message by email. A photo in swimwear may be hidden by mistake.

**If a photo may show the sexual abuse of a child, don't open, download, copy or send it,** and leave it hidden. Go to [Child sexual abuse](#child-sexual-abuse).

### Switching it on

1. The privacy page says that Google checks shared photos. It is only true while this is on, so switch it on right after that page goes live, and change the page before switching it off for good.
2. The server has its `GOOGLE_VISION_KEY` (see "Secrets" in [the architecture](architecture.md)). Without it every new photo waits.
3. Do all of this on `test` first. Share a photo of food there, and see it arrive for someone else.
4. `npm run safety live check-photos on`

### "Shared photos are waiting to be checked"

This email comes once, when a photo has waited for an hour. It goes on trying by itself. Look for "A photo wasn’t checked" in the server's logs in Cloudflare:

| It says | What it means |
|---|---|
| Nothing | The month's limit was reached, or the key is missing. The limit is `PHOTO_CHECKS_A_MONTH` in `server/cloudflare.config.ts`, and a new month starts by itself. |
| `http_400` or `http_403` | Google refused the key: it was deleted, isn't allowed to use Cloud Vision, or billing stopped. |
| `http_429` | Too many at once. Wait. |
| `http_5…`, `google_…` or `unknown` | Google has a problem. Wait, or look at `https://status.cloud.google.com`. |
