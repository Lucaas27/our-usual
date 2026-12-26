import { Hono } from "hono";
import { newKey } from "./keys.ts";
import { headersOf, look } from "./web-page.ts";

// The Terms and Conditions, which people accept in the app. The code calls them the rules. Every
// sentence is a rule or a promise, and some
// name what the code does or what docs/safety.md says we do. Lucas approves the words.

/**
 * The day the rules last changed. A new day asks everyone to accept again, so change it whenever the
 * rules mean something new, and not for a spelling mistake.
 */
export const rulesVersion = "2026-12-26";

export const rulesPage = new Hono<{ Bindings: Cloudflare.Env }>();

// Where they were before they had this name.
rulesPage.get("/rules", (c) => c.redirect("/terms", 301));

rulesPage.get("/terms", (c) => {
	const nonce = newKey();
	return c.html(page(nonce), 200, headersOf(nonce));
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
${look}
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
<li>Anything illegal, or that helps someone break the law. This includes supporting terrorism.</li>
<li>Threats, bullying, or hate towards people for who they are.</li>
<li>Sexual content, and anything that harms or sexualises children.</li>
<li>Violence or cruelty, and anything that encourages people to hurt themselves or others.</li>
<li>Anything that encourages or teaches suicide, self-harm or an eating disorder, shames people for their bodies, or dares people to do something dangerous.</li>
<li>Someone’s private information, or a photo of them that they wouldn’t want shared.</li>
<li>Words or photos that belong to someone else, unless they said yes.</li>
<li>Spam, adverts, made-up visits, and pretending to be someone else.</li>
<li>Breaking into accounts, disrupting the app, or getting round a block or a ban.</li>
</ul>
<p>An honest low score is fine, and so is saying why.</p>

<h2>What we do about it</h2>
<p>You can report a visit, a comment, a place to try, the name of a list or a person in the app. We look at every report within 3 to 5 business days. We look first at reports that a child may be in danger. Our <a href="/help">help and safety</a> page shows you how to report, block and stop sharing.</p>
<ul>
<li>We remove what breaks these terms. If it looks illegal, we remove it as soon as we know about it.</li>
<li>We can suspend or ban the account it came from. How serious it is, and whether it happened before, decides which.</li>
<li>If someone is in danger, or the law requires it, we can tell the police.</li>
</ul>
<p>When you report something, we look at it within 3 to 5 business days, and then remove it or leave it. We can also stop the person from sharing. The person isn’t told who reported them. We don’t usually write back to say what we decided, but you can ask.</p>

<h2>How we protect you</h2>
<p><strong>Terrorism.</strong> We remove it as soon as we know about it, and ban the account. We remove any account that belongs to a banned group.</p>
<p><strong>Sexual abuse of children.</strong> We hide it as soon as we know about it, ban the account, and report it to the National Crime Agency, as the law requires.</p>
<p><strong>Anything else illegal.</strong> This includes threats, stalking, hate crimes and sharing someone’s intimate photos. We remove it as soon as we know about it.</p>
<p><strong>If you’re under 18.</strong> Nobody of any age may post pornography, or anything that encourages suicide, self-harm or eating disorders. We remove it as soon as we know about it. The same goes for bullying, abuse or hate about who someone is, violence against people or animals, dangerous challenges, encouraging people to take harmful substances, and shaming people’s bodies. These rules are the same at every age, because we don’t know how old you are.</p>
<p><strong>What the app does by itself.</strong> A computer checks shared photos and profile photos for nudity before other people see them. If yours is hidden, you can ask us to look again. In public lists, it hides part of some swear words and insults. A new account’s photos wait three days before everyone can see them. If two people report a visit or a person, those photos are hidden from everyone outside the list until someone has looked.</p>

<h2>If you think we got it wrong</h2>
<p>Write to <a href="mailto:tastediary@lucasgomes.dev">tastediary@lucasgomes.dev</a>, or use Contact us in Settings. You can do this if we removed something of yours or closed your account, or if you reported something and don’t agree with what we did. Say what happened and why you disagree. We’ll look again and tell you what we decide.</p>
<p>You don’t need an account to write to us. If we removed something, hid it or closed your account and these terms didn’t allow it, you may have the right to take us to court for breaking our agreement with you. You can also tell us if you think we aren’t keeping people safe, or aren’t respecting your privacy or your right to say what you think.</p>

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
