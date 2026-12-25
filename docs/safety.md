# Reports

The app promises that we look at every report within three days. Reports wait in the `reports` table of the live database. The server emails us when a new one arrives, without what was said, and once a day while one has waited for two days or more. The table is what counts, because an email can go missing.

Everything below is a command, so nobody types SQL into the live database. Run them inside `server/`, after `export CLOUDFLARE_ACCOUNT_ID=…`. Each names the server, `test` or `live`, says what it will do, and waits for you to type `yes`. They are in `server/safety/commands.ts`, with tests.

## Look at new ones

```bash
npm run safety live reports
```

It shows what each comment, shared note or name said when it was reported, and the command to use next. A visit reported for its photos has them in the `photos` bucket, at the address it shows.

## Act on one

| Command | What it does |
|---|---|
| `npm run safety live delete-comment REPORT` | Deletes the comment, for good. |
| `npm run safety live take-out REPORT` | Takes the visit out of the list it was reported in, and out of any other that is public. What was said about it there is deleted. It stays in its author's own diary, but neither its author nor the list's owner can put it back in those lists. |
| `npm run safety live close REPORT` | Says that we looked, and changes nothing else. |

Each also closes every other report of the same thing.

Once two different people have reported a visit, its photos are hidden from everyone who isn't in the list. The same goes for someone's own photo once two people have reported them. They show again when the reports are closed. See [the decision](adr/2026-12-25-some-photos-wait.md).

Never edit someone's diary, and read only what the report is about.
