# The rules come before anything public

The rules are what the app calls the Terms and Conditions.

## Decision

- One screen asks people to accept the rules of use and to say that they are 13 or over. We store when they accepted and which version, and nothing about their age.
- A new account can't go on without accepting. Until then nothing of the diary is sent, and saying no deletes the account that was just made, because the person may be under 13, and leaves the diary on the phone. The server does this only for an account with no name, diary or list, and it keeps a ban, as deleting an account does. Its phones aren't told to erase anything. Without signal, the empty account stays.
- An account from before the rules is asked once. After a no, its diary and private lists work as before. It can't make a list public, add to a public one, show its visits in one, or comment or react there. Doing one of those asks again.
- The server refuses those with `rules_first`. A visit ticked for a public list is still saved, and only stays out of that list until they accept. It then goes in by itself, unless they unticked or deleted it, it was taken out, or they left the list meanwhile.
- The server holds back only an app that says it can show the rules, with a `Can-Accept-Rules` header. Older versions carry on as before.
- The version is the date on the rules, `rulesVersion` in `server/src/rules-page.ts`. A new date asks everyone again.

## Why

The diary belongs to the person, so a no must never cost them any of it. A refusal that an old version doesn't know would look like a fault in the app, and stop it saving.

The header is used and not the version number, because development builds always say 1.0.0.

## Rejected

- **Refusing a whole batch of diary changes that names a public list.** The phone would stop saving everything else in it.
- **Asking for a birth date.** It is one more private thing to keep, and people can make it up just as easily.
