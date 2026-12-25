# Old versions are asked to update

## Decision

- The app says its version with every request. The server can refuse versions below a number we set, and starts by refusing none.
- A refused app says that it is time to update, once each time it is opened. The diary stays readable, and new visits wait on the phone.
- Signing out, deleting the account and writing to us work from any version.
- Every version works for at least six months after the next one is released.
- The version isn't stored or logged.

## Why

An app can stay on a phone for years. Without this, the server could never drop an old request, and a version with a bad fault could never be stopped. It must be in the app before launch, because a version without the screen can't be asked.

## Rejected

- **Locking the whole app until it is updated.** The diary is the person's own, and is on their phone.
- **Asking everyone to update after each release.** It interrupts people for no gain to them.
- **Asking Apple which version is newest.** It says what exists, not what the server still supports.
