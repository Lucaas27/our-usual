import { Hono } from "hono";
import { newKey } from "./keys.ts";

// The Terms and Conditions, which people accept in the app. The code calls them the rules. Every
// sentence is a rule or a promise, and some
// name what the code does or what docs/safety.md says we do. Lucas approves the words.

/**
 * The day the rules last changed. A new day asks everyone to accept again, so change it whenever the
 * rules mean something new, and not for a spelling mistake.
 */
export const rulesVersion = "2026-12-25";

export const rulesPage = new Hono<{ Bindings: Cloudflare.Env }>();

// Where they were before they had this name.
rulesPage.get("/rules", (c) => c.redirect("/terms", 301));

rulesPage.get("/terms", (c) => {
	const nonce = newKey();
	return c.html(page(nonce), 200, {
		"Content-Security-Policy": [
			"default-src 'none'",
			`style-src 'nonce-${nonce}'`,
			"base-uri 'none'",
			"form-action 'none'",
			"frame-ancestors 'none'",
		].join("; "),
		// "no-transform", or Cloudflare could hide the email address behind a script that can't run here.
		"Cache-Control": "no-cache, no-transform",
		"Referrer-Policy": "no-referrer",
		"X-Content-Type-Options": "nosniff",
		// It names a person, so searches for them shouldn't bring it up.
		"X-Robots-Tag": "noindex",
	});
});

const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(
	new Date(rulesVersion),
);

// It looks like the privacy policy, in privacy-page.ts.
const page = (nonce: string) => `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="dark light">
<title>TasteDiary Terms and Conditions</title>
<style nonce="${nonce}">
:root { --background: #171b27; --ink: #f3f5fb; --muted: #a9b1c6; --accent: #aebbff; }
@media (prefers-color-scheme: light) {
	:root { --background: #ffffff; --ink: #171c2b; --muted: #59627a; --accent: #3b4cc0; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--background); color: var(--ink); font: 1.0625rem/1.55 system-ui, sans-serif; }
main { max-width: 40rem; margin: 0 auto; padding: 3rem 1.25rem 4rem; }
h1 { margin: 0 0 .25rem; font-size: 1.875rem; line-height: 1.2; }
h2 { margin: 2.25rem 0 .5rem; font-size: 1.25rem; line-height: 1.3; }
p { margin: 0 0 .75rem; }
ul { margin: 0 0 .75rem; padding-left: 1.25rem; }
li { margin-bottom: .4rem; }
a { color: var(--accent); }
a:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
.date { margin-bottom: 1.5rem; color: var(--muted); }
</style>
</head>
<body>
<main>
<h1>Terms and Conditions</h1>
<p class="date">Last changed on ${day}</p>

<p>TasteDiary is made by Lucas Gomes in the United Kingdom. These terms are between you and him. They cover your account and everything other people can see: your name and photo, and what you put or say in lists.</p>
<p>You must be 13 or over to have an account.</p>

<h2>What isn’t allowed</h2>
<ul>
<li>Anything illegal, or that helps someone break the law.</li>
<li>Threats, bullying, or hate towards people for who they are.</li>
<li>Sexual content, and anything that harms or sexualises children.</li>
<li>Violence or cruelty, and anything that encourages people to hurt themselves.</li>
<li>Someone’s private information, or a photo of them that they wouldn’t want shared.</li>
<li>Words or photos that belong to someone else, unless they said yes.</li>
<li>Spam, adverts, made-up visits, and pretending to be someone else.</li>
<li>Breaking into accounts, disrupting the app, or getting round a block or a ban.</li>
</ul>
<p>An honest low score is fine, and so is saying why.</p>

<h2>What we do about it</h2>
<p>You can report a visit, a comment or a person in the app, with the three dots beside them. We look at every report as soon as possible.</p>
<ul>
<li>We remove what breaks these terms. If it looks illegal, we remove it as soon as we know about it.</li>
<li>We can suspend or ban the account it came from. How serious it is, and whether it happened before, decides which.</li>
<li>If someone is in danger, or the law requires it, we can tell the police.</li>
</ul>

<h2>If you think we got it wrong</h2>
<p>Write to <a href="mailto:tastediary@lucasgomes.dev">tastediary@lucasgomes.dev</a>, or use Contact us in Settings. You can do this if we removed something of yours or closed your account, or if you reported something and don’t agree with what we did. Say what happened and why you disagree. We’ll look again and tell you what we decide.</p>

<h2>What you write is yours</h2>
<p>Your words and photos belong to you. You let us store them, and show them to the people you share them with, so that the app can work. Our <a href="/privacy">privacy policy</a> says who sees what, and how long we keep it.</p>

<h2>What we can’t promise</h2>
<p>We try to keep TasteDiary working and your diary safe, but we can’t promise that it will always be there or never have a fault. Scores and notes are other people’s opinions, and details of a place can be wrong or out of date. Always ask the place itself about allergies.</p>
<p>Nothing here takes away rights that the law gives you, or limits our responsibility where the law doesn’t allow it.</p>

<h2>If you want to stop</h2>
<p>You can stop at any time. To delete your account, open Settings in the app and choose Delete account. You can also keep a diary on your phone without an account.</p>
<p>If you already had an account and don’t accept these terms, your diary stays as it is. You just can’t make a list public, add to a public list, show your visits in one, or comment or react there.</p>

<h2>The law</h2>
<p>UK law applies to these terms.</p>

<h2>Changes</h2>
<p>If we change what these terms mean, we’ll change the date at the top and ask you in the app to accept them again.</p>
</main>
</body>
</html>
`;
