# A deleted account is erased from every phone

## Decision

- Deleting an account erases the diary on every phone still signed in to it, the next time each connects. Lucas chose this on 25 December 2026.
- To do that, the server keeps the hash of each of those phones' keys for a year, which is as long as an unused phone stays signed in. It keeps nothing about whose they were.
- A phone erases only when the server says for certain that the account was deleted, and only a diary that was in that account. Any other answer, or none, erases nothing.
- Signing out other phones from Settings leaves the diary on them, as when the server signs a phone out for any other reason.
- Deleting asks for a new sign-in with Apple or Google. Versions of the app from before this can still delete without one.
- A phone that holds a diary from another account asks before adding it to the one that signs in.

## Why

The app says that nobody can bring a deleted diary back, so a copy on a second phone made that untrue. But a diary erased by mistake is the worst fault this app could have, so the answer that erases is one that no error can look like.

If Apple or Google can't confirm someone, they can't delete the account in the app until that works. They can write to us instead.

## Rejected

- **Changing the words to say that other phones keep their copy.** Simpler, but not what someone who deletes everything wants.
- **Treating "signed out" as "deleted" when the first answer was lost.** The phone may have been signed out from elsewhere, with things on it that were never sent.
- **Insisting on a new sign-in from every version.** People with an older app couldn't delete their account, which Apple requires.
