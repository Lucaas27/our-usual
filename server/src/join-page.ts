import { Hono } from "hono";
import { newKey } from "./keys.ts";
import { notTooManyPages } from "./not-too-often.ts";

// The web page that an invitation link opens. The code comes after the # in the link, which browsers
// keep to themselves, so this server never hears it. Only the page's own script reads it, to pass
// it to the app. On a phone with a version of the app that knows our own address, iOS opens the app
// instead of this page: see app-links.ts. Nothing here may send it anywhere, so the page may not ask for anything at all.

export const joinPage = new Hono<{ Bindings: Cloudflare.Env }>();

joinPage.get("/join", notTooManyPages, (c) => {
	const nonce = newKey();
	return c.html(page(nonce), 200, {
		"Content-Security-Policy": [
			"default-src 'none'",
			`script-src 'nonce-${nonce}'`,
			`style-src 'nonce-${nonce}'`,
			"base-uri 'none'",
			"form-action 'none'",
			"frame-ancestors 'none'",
		].join("; "),
		"Cache-Control": "no-store, no-transform",
		"Referrer-Policy": "no-referrer",
		"X-Content-Type-Options": "nosniff",
		"X-Robots-Tag": "noindex, nofollow",
	});
});

// The scheme is the one in app/app.json, and the address is app/src/app/join.tsx.
const page = (nonce: string) => `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<meta name="color-scheme" content="dark light">
<title>You’re invited to a list in TasteDiary</title>
<meta name="description" content="Open this on your phone to see who invited you.">
<style nonce="${nonce}">
:root { --background: #171b27; --ink: #f3f5fb; --muted: #a9b1c6; --accent: #aebbff; --on-accent: #161c3d; }
@media (prefers-color-scheme: light) {
	:root { --background: #ffffff; --ink: #171c2b; --muted: #59627a; --accent: #3b4cc0; --on-accent: #ffffff; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--background); color: var(--ink); font: 1.0625rem/1.5 system-ui, sans-serif; }
main { max-width: 28rem; margin: 0 auto; padding: 4rem 1.25rem 2.5rem; }
h1 { margin: 0 0 0.75rem; font-size: 1.875rem; line-height: 1.2; }
h2 { margin: 2.5rem 0 0.25rem; font-size: 1.1875rem; }
p { margin: 0; color: var(--muted); }
a { display: block; margin-top: 1.75rem; padding: 1rem; border-radius: 1.125rem; background: var(--accent); color: var(--on-accent); font-weight: 600; text-align: center; text-decoration: none; }
a:focus-visible { outline: 3px solid var(--ink); outline-offset: 3px; }
[hidden] { display: none; }
</style>
</head>
<body>
<main>
<div id="whole" hidden>
<h1>You’re invited to a list in TasteDiary</h1>
<p>Open the app to see who invited you, then join or say no. The link lets one person in, once, within 14 days.</p>
<a id="open">Open in TasteDiary</a>
<h2>Don’t have the app?</h2>
<p>TasteDiary is an iPhone app that only invited testers can get for now. Ask whoever sent you this link how to get it. Once you have it, open this link again.</p>
</div>
<div id="broken" hidden>
<h1>Part of this link is missing</h1>
<p>Open the whole link from the message it came in, or ask whoever sent it for a new one.</p>
</div>
<noscript>
<h1>You’re invited to a list in TasteDiary</h1>
<p>This page needs JavaScript to pass your invitation to the app. Turn it on, then open the link again.</p>
</noscript>
</main>
<script nonce="${nonce}">
function show() {
	const code = location.hash.slice(1);
	const isWhole = /^[A-Za-z0-9_-]{43}$/.test(code);
	document.getElementById("whole").hidden = !isWhole;
	document.getElementById("broken").hidden = isWhole;
	if (isWhole) document.getElementById("open").href = "tastediary://join?code=" + code;
}
show();
addEventListener("hashchange", show);
</script>
</body>
</html>
`;
