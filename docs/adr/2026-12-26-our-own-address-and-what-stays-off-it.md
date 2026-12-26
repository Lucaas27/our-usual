# Our own address, and what stays off it

## Decision

- New versions of the app use `https://tastediary.lucasgomes.dev` for the account, photos, lists, invitation links, the Terms and the privacy policy.
- The files of UK places stay on `workers.dev`, in every version. The server refuses them on our own address.
- The `workers.dev` address keeps answering everything, without redirects, for as long as a supported version of the app uses it.
- Nothing that says where someone is, or that lets someone in, is ever part of an address on our own domain. It goes in the body of a `POST`, and the server refuses the old form there: the town of a search, the place that dishes are suggested for, and the code of an invitation.
- An invitation link keeps its code after the `#`. iOS opens the app straight from the link. Without the app, the same link shows the web page.
- The domain is attached to the live server by hand, and is not in `server/cloudflare.config.ts`. The test server has no address of its own.
- Our own address tells browsers to always use encryption. It says so for that one name, not for the rest of `lucasgomes.dev`.

## Why

The old address carries an account's name, can't move to another host, and can't be used for links that open the app safely. With `tastediary://`, any app may claim to be the one that opens an invitation. With a link on our own domain, Apple checks with us which app it belongs to.

On our own domain, Cloudflare keeps the address of each request for up to 31 days, with the internet address it came from. On `workers.dev` it keeps none for us. A map square names the area someone looks at, and the privacy page promises that we keep no record of it. A code works for 14 days, so one in a record would still let someone in. Browsers and phones never send what comes after the `#`, and Cloudflare's records don't hold bodies.

Refusing the old form means that a mistake shows the first time someone tries it, and not in a record a month later.

A deploy that names a domain sets it again each time, and the key that deploys isn't allowed to. That would fail, and put the old version back, on every merge. It would also switch `workers.dev` off unless told otherwise.

## Rejected

- **Everything on our own address.** Simpler, but the promise about map areas would stop being true.
- **Redirecting the old address.** Older apps would follow it with map squares and codes in the address, and some requests lose their body or key on the way.
- **The code in a header.** Hidden as well, but easy to lose, and a body is what the app already sends.
- **Letting the deploy key attach domains.** It could then point any name on `lucasgomes.dev` at any server. Nothing needs that more than once.
- **Taking `tastediary://` off the web page.** Older versions, and people who opened the link in a browser, still need its button. Once no supported version does, make the page's button unnecessary or remove it.
