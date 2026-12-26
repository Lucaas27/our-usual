# Outside services

What TasteDiary relies on that somebody else runs. None of them promises us that it will be up: they are free, or their terms rule it out. Terms and limits were read on 26 December 2026, on the pages linked here. Read them again before launch, before charging for anything, and when adding a service. This is our own reading, not a lawyer's.

What people have already logged stays on their phones whatever happens here.

## What each one is for, and what if it stops

| Service | What for | If it is down | What we'd notice first | What we'd do |
|---|---|---|---|---|
| **OpenFreeMap** | The map's pictures and lettering, straight to the phone | The map should say that it couldn’t load, with Try again. We have only tried that in tests, not with the real host down. Lists, search and logging still work | Nobody tells us. Someone writes, or we see it ourselves | Wait if it is short. If it closes, see "Changing the map's host" |
| **Cloudflare** | The server, database, photos, place files, nightly copies, our domain, and emails to us | No signing in, sharing, or new areas of places. The phone keeps changes and sends them later. OpenFreeMap also uses Cloudflare, so the map can go at the same time | The "live server is not answering" issue. Emails that fail are logged as errors, and Cloudflare tells us after 5 in 15 minutes | [The runbook](runbook.md). If a free limit ran out, wait for midnight UTC or move to the paid plan |
| **Overture Maps**, on Amazon's storage | UK places, once a month | Nothing: phones keep getting the last good version | The "monthly update of UK places failed" issue | Read the run, fix it, run it again. Overture deletes releases after 60 days, but our own versions stay |
| **DuckDB's download site** | A part that the monthly job fetches to read Overture's files | As for Overture | The same issue | The same |
| **Apple**: sign-in | Signing in, and proving who you are before deleting an account | Nobody new signs in that way. Those signed in stay signed in | Errors our server logs, if it can't get Apple's keys. Otherwise someone writes | Wait. `https://developer.apple.com/system-status/` |
| **Google**: sign-in | The same | The same | The same | Wait. Don't suggest the other one: unless it was already connected in Settings, it starts a second account |
| **Google**: Cloud Vision, once [photo checks](safety.md) are switched on. Nothing is sent to it before that | Looking for nudity in photos that others could see | New photos stay hidden from others, and their authors still see them. They are checked by themselves later | One email from our server, after an hour | Wait, or see "Shared photos are waiting to be checked" in [Reports](safety.md) |
| **Apple**: notifications | Invitations, comments and reactions | They don't arrive, and aren't sent again. All of it is still in the app | Errors our server logs | Wait. If the key was refused, see "A key leaked" in the runbook |
| **Apple**: TestFlight, and the inbox our emails go to | Getting the app to people, and reading what they write | No new builds, or late emails. The installed app still works | The TestFlight run fails | Wait, then run it again |
| **Google Maps** short links | Asking where a shared `maps.app.goo.gl` link leads (`app/src/maps-link.ts`) | After six seconds at most, the search opens as for any other link, and the link is kept | Nobody tells us. Someone says that shared places aren't filled in | Fix how the answer is read, or take that step out |
| **GitHub** | The code, checks, deploys, builds, the monthly places, the nightly copy, and telling us that the server is down | Nothing changes for people. We can't deploy, and nobody watches the server | `https://www.githubstatus.com`, or an odd silence | Wait. Places can be published [from a computer](place-data.md) |
| **npm, CocoaPods** and Expo's packages | Building the app and the server | Nothing changes for people | A check or build fails | Wait, then run it again |

GeoNames and OS Open Names are only used by hand, about once a year. Their data comes with the app, so nothing stops if they do.

## Do we keep to their terms?

| Service | What the terms say | Us | If the app earns money |
|---|---|---|---|
| OpenFreeMap: [terms](https://openfreemap.org/tos/) (19 December 2026), [home page](https://openfreemap.org/) | No limit on views, no promise of uptime, and it may stop without notice. Automated collecting isn't allowed, and saving areas for offline use has limits | Fits. We save no areas for offline use. Read the limits before adding that | Allowed. A paid version with a promise exists |
| [OpenMapTiles](https://github.com/openmaptiles/openmaptiles/blob/master/LICENSE.md) and [OpenStreetMap](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines) | A credit that can be seen on the map without tapping | Fits. Both names are on every map, and open the credits page. Naming OpenFreeMap is optional, and that page does | Allowed, with the same credit |
| [Overture's sources](https://docs.overturemaps.org/attribution/) (15 May 2026) | Credits, by source | Fits. The credits page names the same twelve sources as the list | Allowed |
| [GeoNames](https://www.geonames.org/export/), OS Open Names | A credit | Fits. See [place data](place-data.md) | Allowed |
| Cloudflare: [terms](https://www.cloudflare.com/terms/), [server](https://developers.cloudflare.com/workers/platform/limits/), [database](https://developers.cloudflare.com/d1/platform/pricing/), [files](https://developers.cloudflare.com/r2/pricing/), [email](https://developers.cloudflare.com/email-service/platform/limits/) | It may stop a free service at any time. Free each day: 100,000 requests, 5 million database rows read and 100,000 written. Free each month: 10 GB of files. Beyond that, files are billed. Free email goes only to inboxes we confirmed. New terms start on 15 January 2027 | Fits. We write only to our own inbox | We found nothing against it. The paid plan, from $5 a month, lifts the daily limits but still promises no uptime |
| Apple: [developer agreement](https://developer.apple.com/support/terms/apple-developer-program-license-agreement/), 2.8, 3.3.5(C) and Attachment 1; [TestFlight](https://developer.apple.com/testflight/) | Notifications aren't guaranteed, and may hold nothing sensitive and no advertising unless people opted in. TestFlight takes up to 10,000 outside testers, for 90 days a build | Fits. Notifications are off until someone asks for them, and never say what was written | Notifications and sign-in can't be what people pay for. Read Apple's rules on in-app purchase first |
| Google sign-in: [rules](https://developers.google.com/identity/protocols/oauth2/policies) (5 August 2026) | A safe browser, no more information than needed, and for an app open to everyone, a home page and checked name | Fits for testing. The home page is still to do, in [Before launch](launch.md) | No difference found |
| Google Cloud Vision: [use of data](https://docs.cloud.google.com/vision/docs/data-usage), [prices](https://cloud.google.com/vision/pricing), [limits](https://docs.cloud.google.com/vision/quotas), [where data stays](https://docs.cloud.google.com/terms/data-residency) | A photo sent for an immediate answer stays in memory, isn't stored and isn't used for training. Google logs when a request came and how large it was. It covers this with its Cloud Data Processing Addendum. It promises a place, such as the EU, only for reading text, so photos may be handled anywhere it works. Needs a billing account. The first 1,000 a month are free, then $1.50 for each 1,000, and 1,800 a minute at most | Fits once the privacy policy names it. We use only the immediate request, send the photo and nothing about whose it is, and stop at 5,000 a month, about $6. Read the addendum before switching it on | No difference found |
| Google Maps: [terms](https://www.google.com/intl/en-GB_ALL/help/terms_maps/) (4 June 2025) | No mass downloads, no building a list of businesses or a product from its content | One link at a time, only when a person shares it, and only the address it leads to. The page is never fetched. We think that fits, but Google doesn't offer this as a service, so it can change or be refused | The same doubt, and it matters more. Never collect these answers, or follow links nobody just shared |
| GitHub: [Actions terms](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features) (27 August 2026), [machines](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) | Free for public repositories, including the Mac we build on. Only for making, testing and publishing the project, not for running part of a service | Checks, builds and deploys fit. The nightly copy and the check every ten minutes are small, but closer to running a service | No difference. Making the repository private would end the free use |
| [CocoaPods](https://blog.cocoapods.org/CocoaPods-Specs-Repo/) | Takes no new versions since December 2026. What is there still installs | Fits. Builds go on, but a fix for something we get only from there won't come | No difference |

## Changing the map's host

The map's two addresses are in the app (`app/src/ui/map-style.ts`), so moving to another host takes a release. We looked at letting our server name other addresses, with the built-in ones as the fallback, and left it out for now:

- **It wouldn't save the slow part.** The privacy policy names OpenFreeMap, and promises to tell people in the app before a change that matters to them. A new host needs that first, whoever sends the address.
- **There is nowhere to switch to.** Another host must have the same layers and the same lettering, and we have none ready. That is most of the work.
- **The credits page is in the app too.** It says that the map is from OpenFreeMap, which would be wrong until a release.
- **It adds a risk.** Whoever got into our server could send every phone's map requests, which show roughly where people are, to a host of their own.
- **Little is lost meanwhile.** The app works without a map, and while it is only on TestFlight a new build reaches everyone quickly.

Look at it again when the app is in the App Store, where a release takes longer and many people update late, or when a second host is ready.

If OpenFreeMap closes:

1. Choose. OpenFreeMap's code and [weekly files](https://openfreemap.org/) are free to run ourselves, and they have the layers and lettering we use. Others charge, and most need a key.
2. If we run it, keep it off our own domain, where Cloudflare records each address asked for. See [our own address](our-own-address.md).
3. Change the privacy policy first, then the credits, then the two addresses, and release.

## Jobs that never run

A failed monthly job opens an issue. One that never starts tells nobody. GitHub can [drop a scheduled run when it is busy](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows), and stops all of them after 60 days without activity in the repository. Its pages don't promise a warning.

We added no alarm for it: the next month's run catches up, and places a month older do little harm. After a quiet spell, look at the Actions tab and start **UK places** by hand if the last run is old.

A run can also find nothing new and still succeed, so the job runs on the 28th, after the latest date in [Overture's calendar](https://docs.overturemaps.org/release-calendar/), 26 May 2027. Changes that can break the job come in March, June, September and December.
