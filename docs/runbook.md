# When things go wrong

For whoever is fixing it, person or agent. Run the commands in `server/`, after `export CLOUDFLARE_ACCOUNT_ID=…`. The test server is `tastediary-staging`, with database `b63a076c-76b6-44a3-a39d-26a33e82ad33`. The live one is `tastediary`, with `b1394878-f347-4886-b7c2-0fd716cec4f5`. Try a step on the test one first when there is time.

People's phones keep their whole diary and hold back what they can't send, so a server that is down for an hour loses nothing. Don't rush a step that can't be undone.

If the trouble is with something we don't run, such as the map, signing in or notifications, see [Outside services](outside-services.md).

## The server is down or answers with errors

1. Ask `https://tastediary.lucasgomes.dev/health` and `https://tastediary.lucasggomees.workers.dev/health`. `ok: true` with the version means it can reach its database and its files. If only the first fails, the trouble is with our domain, not the server: see [our own address](our-own-address.md).
2. See if Cloudflare itself has a problem: `https://www.cloudflarestatus.com`.
3. Did it start with a deploy? Go back, as below.
4. Did a daily limit run out? On the free plan everything stops until midnight UTC. Headroom shows what is used. Wait, or move to the paid plan, which lifts it at once.

## A deploy went wrong

A new version that isn't healthy goes back by itself. For one that is healthy but wrong, see "Getting changes out" in `docs/architecture.md`. *Last tried: 25 December 2026, on the test server.*

## Data was lost or damaged

Going back changes the whole database, for everyone. What people saved since then is gone from the server, though it is still on their phones, which don't know to send it again. To mend one table, prefer copying it from a nightly copy.

**To a restore point.** Exact, and takes seconds. Every deploy prints one as "Database before". Save one yourself before any change by hand:

```bash
npx cf d1 time-travel get-bookmark DATABASE
npx cf d1 time-travel restore DATABASE --bookmark BOOKMARK
```

The answer to a restore names the point before it, so that it can be undone. *Last tried: 25 December 2026, on the test database, in 2 seconds.*

**To a time.** Don't use `--timestamp` unless there is nothing else. Both times we tried, it landed earlier than asked and lost good data. If you must, look at the data straight after, and undo it if it is wrong. Cloudflare keeps 7 days on the free plan and 30 on the paid one.

**From a nightly copy.** They are in the `tastediary-backups` bucket, for 29 days:

```bash
npx cf r2 objects get live/YYYY-MM-DD-HHMM.sql.gz --bucket-name tastediary-backups > copy.sql.gz
gunzip copy.sql.gz && sqlite3 copy.db < copy.sql
```

Read what is missing from `copy.db`, and put back only that. It holds people's diaries: keep it on one computer, and delete it afterwards.

## A key leaked

Make the new key first, save it, check that it works, then delete the old one.

| Key | Where to replace it |
|---|---|
| Cloudflare, one for each GitHub environment | Cloudflare, Manage account, Account API tokens. Then `gh secret set CLOUDFLARE_API_TOKEN --env NAME`. What each may do is in "Keys that deploy" in `docs/architecture.md`. |
| Sign in with Apple | Apple allows two, and both are in use. See "Secrets" in `docs/architecture.md`. |
| Notifications | Apple Developer, Keys. Change `APNS_KEY_ID` in `server/cloudflare.config.ts` too. |
| iPhone certificate and profile | See `docs/testflight.md`. Apps already installed keep working. |

After any leak, look at what was changed: Cloudflare's audit log, and the repository's recent runs.

## Someone may have copied the database or session keys

The server keeps only hashes of session keys, so a copied database can't be used to sign in. If keys themselves got out, sign everyone out. They sign in again, and their phones keep their diaries:

```bash
npx cf d1 query b1394878-f347-4886-b7c2-0fd716cec4f5 --sql "DELETE FROM sessions"
```

If personal information got out, write down what, whose and when you learned of it. The regulator, the ICO, expects to hear of a serious leak within 72 hours, at `https://ico.org.uk`. Tell the people it touches too, in plain words.

## What runs out

| What | When | How to renew |
|---|---|---|
| Each TestFlight build | 90 days after it was sent | Send a new one |
| iPhone certificate and profile | A year after they were made | `docs/testflight.md` |
| Apple developer membership | Yearly | Apple Developer, Membership |
| `lucasgomes.dev`, which the app uses for the account, and our emails come from | Yearly | Cloudflare, Domain Registration |
