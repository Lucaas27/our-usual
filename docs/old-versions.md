# Old versions of the app

People update when they like, so the server meets old versions for a long time. The app says which version it is in an `App-Version` header. The server refuses one that is older than `OLDEST_APP` in `server/cloudflare.config.ts`, with status 426 and `too_old`. The app then shows "Time to update TasteDiary", and Settings keeps a reminder.

## What always works

- The diary on the phone stays readable, and people can still log visits. Those wait on the phone, and go to the account after the update.
- Signing out, saying no to the rules, deleting the account and Contact us work from any version. So does asking for the code that deleting starts with. Never change those requests in a way that an old version doesn't know.

## Proving who someone is

The app sends `Can-Prove: yes` with every request, from the first version that asks people to sign in again before deleting their account. Once a phone has said so, the server insists on that new sign-in, and no longer lets that phone add another way to sign in. It is a header and not a version number so that no version can be shut out by a wrong guess. A phone that goes back to an older version must update again to delete the account.

Once every supported version sends it, make the server insist for everyone, and remove `POST /me/sign-ins`.

## Raising the oldest version

`0.0.0` means that every version works. Prefer to leave it there, and to change the server in ways that old versions understand.

1. Check that a newer version is in TestFlight, and in the App Store once the app is there. The Update button must lead to it.
2. Change the second `0.0.0` in `OLDEST_APP`, the live one. Leave the test server's alone: development builds always say `1.0.0`.
3. After the merge, `curl -i -H "App-Version: 1.24.0" https://tastediary.lucasggomees.workers.dev/places/current` with a version that is now too old must answer 426.

Versions up to 1.23 don't say which they are and don't have the screen, so the server always answers them. They can't be retired this way.

## Versions that can't show the rules

People accept the rules of use before they do anything public, but versions from before that screen can't ask. A version that can says so in a `Can-Accept-Rules` header, and the server holds back only those (`mustAcceptRules` in `server/src/rules.ts`). So someone with an older version can still make a list public or comment there without having accepted. To close that gap, raise the oldest version to the first one with the screen. Versions up to 1.23 don't say which they are, so also take the check for the header out once nobody uses those.

## Versions that show the first of the month

People outside a public list get only the month of a visit. The server sends it as the first of that month, because versions up to 1.26 leave out a visit without a whole date. They show "1 Dec" for any visit in December, and on the first two days of a month "today" or "yesterday". Once none of them is supported, `forOutsiders` in `server/src/public-lists.ts` could send the month alone, if the versions left can read it.

## Versions that put private things in an address

Versions up to 1.24 use the `workers.dev` address for everything, and put invitation codes, towns and places in it. Once none of them is supported, remove `GET /invitations/:code`, `POST /invitations/:code/join`, `GET /public/lists` and `GET /public/dishes`. The `workers.dev` address itself must stay, for the map.

## At launch

`openUpdate` in `app/src/version.ts` opens TestFlight. Make it open the app's page in the App Store.
