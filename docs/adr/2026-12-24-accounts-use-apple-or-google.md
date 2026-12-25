# Accounts use Apple or Google, and we keep almost nothing about people

## Decision

- People sign in with Apple or Google. There are no passwords, and signing in is optional.
- The phone gets a signed token from Apple or Google, made for a one-time code from our server. The server checks it, then gives the phone its own session key. Only a hash of that key is stored.
- We store the ID that Apple or Google gives us for a person, plus the name and photo they choose. We don't ask for or store an email address.
- An account opens with the one that made it. The app no longer offers to connect the other, because the owner found it unneeded. The server still accepts it from older versions, and accounts that have both keep both. Accounts are never joined because an email address matches.
- Deleting an account also tells Apple to forget the app, which Apple requires. It asks for a new sign-in first: see "A deleted account is erased from every phone".

## Why

Passwords would need resets, emails and protection against theft. Apple can hide someone's real address, so matching by email would often fail, and a wrong match would open one person's diary to another. What we don't store can't leak.

The cost: someone who signs in with Google after using Apple gets a new, empty account.

## Rejected

- **An outside sign-in service.** Another company would hold everyone's identity, for two buttons we can check ourselves.
- **Email and password, or a link by email.** More to build and protect, and it needs an email sender.
