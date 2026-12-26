# Our own address

`https://tastediary.lucasgomes.dev` is the live server's main address. `https://tastediary.lucasggomees.workers.dev` is the same server, for the map and for versions of the app up to 1.24. [The decision](adr/2026-12-26-our-own-address-and-what-stays-off-it.md) says why there are two.

## What may be in an address

Cloudflare keeps the address of each request on our own domain for up to 31 days. Before you add a route, ask what its address would tell someone who read that record.

| Route | What its address says | On our own address |
|---|---|---|
| `/places/*` | The area someone looks at | Refused. Only on `workers.dev` |
| `GET /public/lists?latitude=…` | The town they search | Refused. `POST /public/lists/search` |
| `GET /public/dishes?place=…` | The real place they are logging | Refused. `POST /public/dishes` |
| `/invitations/CODE`, `/invitations/CODE/join` | A code that lets someone in | Refused. `POST /invitations/look` and `/invitations/join` |
| `/join#CODE` | Nothing. The code never leaves the phone | Allowed |
| `/lists/…`, `/public/lists/ID/…`, `/people/…`, `/public/people/…`, `/diary/visits/…`, `/blocks/ID`, `/reports/ID`, `/photo-checks/ID/asked` | Random IDs of a list, person, visit, photo, comment or report, and which reaction | Allowed. They open nothing without a key, but show that one internet address asked about them, or blocked that person |
| `/me/devices/ID` | The hash of a device's key, which can't be used to sign in | Allowed |
| `/diary/changes?since=…`, `/lists/ID/entries?…`, `?v=…` on photos | A counter, random IDs, or the hash of a photo's name | Allowed |

The private page for reports has a name of its own, `reports.tastediary.lucasgomes.dev`, and nothing of the app answers there. Its addresses hold the random ID of a report or a photo check, and the name of an action. See [Reports](safety.md#setting-up-the-page).

The list of what is refused is in `server/src/own-address.ts`. Session keys travel in a header, and what people write travels in a body.

## Attaching it

Do this once, in this order. The main thing: the new server first, then the domain, then the app.

1. Pause the ten-minute check, which would report an address that isn't there yet: `gh workflow disable live-server.yml`
2. Merge, and wait until **Check** on `main` is green. That puts the server that refuses `/places/*` live. Nothing uses the new address yet.
3. Look for anything already on the name. This must print nothing: `dig +short tastediary.lucasgomes.dev`
4. Attach it. `cf` 1.3 has no command for this, so either use the dashboard (Workers & Pages, `tastediary`, Settings, Domains & Routes, Add, **Custom Domain**, `tastediary.lucasgomes.dev`), or send this with someone's own sign-in, never the key that deploys:

   ```
   PUT /accounts/ACCOUNT/workers/domains
   { "hostname": "tastediary.lucasgomes.dev", "service": "tastediary", "zone_name": "lucasgomes.dev" }
   ```

   Never `tastediary-staging`. Cloudflare makes the DNS record and the certificate, usually within minutes. The name then appears in public lists of certificates.
5. Check it, and that the old one didn't change:

   ```bash
   own=https://tastediary.lucasgomes.dev; old=https://tastediary.lucasggomees.workers.dev
   curl -s $own/health; curl -s $old/health                                  # both ok, same version
   curl -s -o /dev/null -w '%{http_code}\n' $own/places/current              # 404
   curl -s -o /dev/null -w '%{http_code}\n' $old/places/current              # 200
   curl -si $own/.well-known/apple-app-site-association                      # 200, application/json, no redirect
   curl -s https://app-site-association.cdn-apple.com/a/v1/tastediary.lucasgomes.dev   # the same, from Apple
   curl -sI $own/privacy | grep -i strict-transport                          # max-age=31536000
   curl -s $own/privacy | grep -c 'mailto:tastediary@lucasgomes.dev'         # 1, not hidden by Cloudflare
   ```

6. Check that Cloudflare still says the server was last deployed by `cf_cli`: `last_deployed_from`, in the answer to `GET /accounts/ACCOUNT/workers/services/tastediary`. With `api` there, the next deploy would stop before changing anything. If so, run the deploy once by hand with `--force`.
7. Start the check again, and run it: `gh workflow enable live-server.yml && gh workflow run live-server.yml`
8. Renew the profile that signs the app, as below.
9. Build for TestFlight, then try a link on a real iPhone. See "Trying a link".

## Signing the app

The app now asks for a capability its profile doesn't have, so **Sign** in the TestFlight workflow fails until this is done. On [Apple Developer](https://developer.apple.com/account/resources), Certificates, Identifiers & Profiles:

1. **Identifiers**, `com.tastediary.app`: tick **Associated Domains**, then Save and confirm. Leave the others as they are. Apple then marks the App ID's profiles as invalid. Apps already installed keep working.
2. **Profiles**, `TasteDiary App Store`: Edit, keep the name and the same Apple Distribution certificate, Save, then Download.
3. Check that it holds what the app needs. Look for `associated-domains`, `applesignin` and `aps-environment` with `production`:

   ```bash
   security cms -D -i "TasteDiary_App_Store.mobileprovision" | grep -A 3 -E 'associated-domains|applesignin|aps-environment'
   ```

4. Replace one secret, then delete the file. The certificate and its password stay the same.

   ```bash
   base64 -i "TasteDiary_App_Store.mobileprovision" | gh secret set IOS_PROVISIONING_PROFILE --env testflight
   ```

A development build on an iPhone needs a new development profile too, which Xcode makes by itself. A simulator needs none.

## Trying a link

Make an invitation in the new version and send it to a phone.

- **With the app:** tapping it in Messages or WhatsApp opens the app on the invitation, naming the list. If it says that the invitation doesn't work any more, iOS didn't pass on the code: stop, and don't give the build to anyone.
- **Do it twice:** once with the app closed, and once with it open.
- **Without the app:** it shows the web page.
- **On a version up to 1.24:** it shows the web page, and its button opens the app.

Typing the address into Safari, or a link inside another web page on our domain, never opens the app. That is how iOS works. Apple keeps the file for up to a day, and a phone reads it when the app is installed or updated.

## Undoing it

- **Before the new app is out:** in the dashboard, remove the custom domain from `tastediary`, or `GET /accounts/ACCOUNT/workers/domains` for its ID and `DELETE /accounts/ACCOUNT/workers/domains/ID`. Take our address out of `live-server.yml`. The old address never stopped.
- **After the new app is out:** don't detach it. That version uses it for everything but the map. Fix the server, or go back to an earlier version of it, which both addresses then use. It must be a version that has the new routes. If the domain itself is the problem, send out a build with `live` in `app/src/server.ts` back on `workers.dev`. Diaries wait safely on the phones meanwhile.
- **Browsers** remember to use encryption for a year. That does no harm, because `.dev` names need it anyway.

## Later

- Never put the domain in `domains` in `server/cloudflare.config.ts`. A deploy would then try to set it each time, with a key that may not.
- `lucasgomes.dev` runs out yearly. If it isn't renewed, the app stops reaching the account.
- For a new name, attach it beside this one, and keep this one for older versions.
