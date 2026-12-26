import { Hono } from "hono";
import { newKey } from "./keys.ts";
import { headersOf, look } from "./web-page.ts";

// Help and safety, which the app's Settings open. It is written for someone of 13. It names buttons
// and says what they do, so change it with them. The numbers were checked on 26 December 2026: check
// them again when something here changes, and at least once a year.

export const helpPage = new Hono<{ Bindings: Cloudflare.Env }>();

helpPage.get("/help", (c) => {
	const nonce = newKey();
	return c.html(page(nonce), 200, headersOf(nonce));
});

/** Drawn here, because the page may fetch nothing. The caption says what matters in each. */
const dots = `<svg viewBox="0 0 320 150" role="img" aria-label="Drawing of a visit in a list. The three dots are in its bottom right corner, with a ring around them.">
<rect class="card" x="4" y="4" width="312" height="142" rx="18"/>
<circle class="soft" cx="40" cy="42" r="18"/>
<rect class="ink" x="70" y="28" width="86" height="10" rx="5"/>
<rect class="soft" x="70" y="46" width="130" height="8" rx="4"/>
<rect class="soft" x="22" y="78" width="210" height="8" rx="4"/>
<rect class="soft" x="22" y="112" width="70" height="8" rx="4"/>
<circle class="ring" cx="278" cy="112" r="24"/>
<circle class="accent" cx="267" cy="112" r="3.5"/><circle class="accent" cx="278" cy="112" r="3.5"/><circle class="accent" cx="289" cy="112" r="3.5"/>
</svg>`;

const choices = `<svg viewBox="0 0 320 120" role="img" aria-label="Drawing of three choices: a padlock for only me, two people for people I choose, and a globe for public.">
<rect class="card" x="4" y="4" width="98" height="112" rx="18"/>
<rect class="card" x="111" y="4" width="98" height="112" rx="18"/>
<rect class="card" x="218" y="4" width="98" height="112" rx="18"/>
<path class="line" d="M43 56v-9a10 10 0 0 1 20 0v9"/><rect class="accent" x="36" y="56" width="34" height="26" rx="6"/>
<circle class="accent" cx="149" cy="48" r="10"/><path class="accent" d="M131 82a18 18 0 0 1 36 0z"/>
<circle class="accent" cx="176" cy="52" r="8"/><path class="accent" d="M171 82a22 22 0 0 0-3-15 14 14 0 0 1 22 15z"/>
<circle class="line" cx="267" cy="60" r="23"/><ellipse class="line" cx="267" cy="60" rx="10" ry="23"/><path class="line" d="M244 60h46"/>
</svg>`;

const page = (nonce: string) => `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="dark light">
<title>TasteDiary help and safety</title>
<style nonce="${nonce}">
${look}
.now { margin: 24px 0; padding: 16px 16px 8px; border-radius: 18px; background: var(--card); }
.now h2 { margin-top: 0; }
ol { padding-left: 1.5em; }
figure { margin: 16px 0; }
figcaption { color: var(--muted); }
svg { display: block; width: 100%; max-width: 352px; height: auto; margin-bottom: 8px; }
.card { fill: var(--card); }
.ink { fill: var(--ink); }
.soft { fill: var(--muted); opacity: .45; }
.accent { fill: var(--accent); }
.line, .ring { fill: none; stroke: var(--accent); stroke-width: 4; stroke-linecap: round; }
</style>
</head>
<body>
<main>
<h1>Help and safety</h1>
<p>How to report, block and stop sharing in TasteDiary, and who to talk to.</p>

<div class="now">
<h2>If you need help now</h2>
<ul>
<li><strong>Someone is in danger:</strong> call <a href="tel:999">999</a>.</li>
<li><strong>You’re under 19 and want to talk:</strong> call Childline on <a href="tel:08001111">0800 1111</a>. It’s free, at any time, about anything. It doesn’t show on the phone bill.</li>
<li><strong>You’re thinking of hurting yourself:</strong> call Samaritans on <a href="tel:116123">116 123</a>. It’s free, at any time, at any age.</li>
<li><strong>You’re worried about eating, for you or a friend:</strong> see <a href="https://www.beateatingdisorders.org.uk/">beateatingdisorders.org.uk</a>.</li>
</ul>
<p>A report in the app isn’t a quick way to get help. These are.</p>
</div>

<h2>How to report something</h2>
<ol>
<li>Tap the three dots, then Report.</li>
<li>Pick what’s wrong. If you think a child could get hurt, pick “A child may be in danger”.</li>
<li>If you want, tell us more in “Something else to tell us?”. You can leave it empty.</li>
<li>Tap Send report. You can block the person at the same time.</li>
</ol>
<figure>
${dots}
<figcaption>The three dots are beside a visit, a comment or a place to try.</figcaption>
</figure>
<ul>
<li><strong>A visit, a comment or a place to try:</strong> the dots are beside it.</li>
<li><strong>A person:</strong> tap their name or photo. The dots are at the top.</li>
<li><strong>The name of a list you’re in:</strong> open the list, tap People, then “Report this list’s name”.</li>
<li><strong>The name of a public list:</strong> open the list. The dots are at the top.</li>
</ul>

<h2>What happens next</h2>
<ul>
<li>A visit, comment or place to try that you report is hidden from you straight away.</li>
<li>A person looks at your report within 3 to 5 business days. We look first at reports that a child may be in danger.</li>
<li>We remove it, or leave it. We can also stop the person from sharing.</li>
<li>We don’t tell them who reported it.</li>
<li>We don’t usually write back, but you can ask us what we decided.</li>
</ul>
<p>You aren’t in trouble for reporting, even if you turn out to be wrong.</p>

<h2>How to block someone</h2>
<p>Tap their name or photo, then the three dots at the top, then Block.</p>
<ul>
<li>You won’t see each other’s lists, visits or comments anywhere in TasteDiary.</li>
<li>They leave your lists, and you leave theirs. If you’re both in someone else’s list, you both stay, but you don’t see each other there.</li>
<li>We don’t tell them. They could notice that you’re gone.</li>
</ul>
<p>To undo it, open Settings, then Blocked people. That doesn’t put you back into each other’s lists.</p>

<h2>How to stop sharing</h2>
<figure>
${choices}
<figcaption>Every list you make has a choice: Only me, People I choose, or Public.</figcaption>
</figure>
<ul>
<li><strong>Your own list:</strong> open it and tap Edit list. Choose Only me, then Save, and nobody else can open it.</li>
<li><strong>Take one person out:</strong> open the list, tap Edit list, then Remove beside their name.</li>
<li><strong>Take one visit out:</strong> open the visit in your diary, untick the list, and save.</li>
<li><strong>Leave someone else’s list:</strong> open it, tap People, then Leave list. Your visits and comments leave with you. The visits stay in your diary.</li>
<li><strong>Stay in a public list, but hidden:</strong> open it, tap People, and switch off “Show mine to everyone”. The people in the list still see you.</li>
</ul>
<p>Someone may have seen or saved something before you stopped sharing it.</p>

<h2>How to keep strangers out</h2>
<ul>
<li>Choose Only me or People I choose. People who aren’t in the list then can’t see it or comment.</li>
<li>Send an invitation link only to the person it’s for. Whoever opens it first can join. If one went to the wrong person, open the list, tap Edit list, then Stop unused links.</li>
<li>Before you make a list public, remember that anyone with an account can see it, with your name and photo.</li>
</ul>

<h2>How to stop comments</h2>
<p>You can’t switch off comments by themselves. You can:</p>
<ul>
<li>stop comments from strangers, by making the list Only me or People I choose</li>
<li>delete any comment in a list you made, with the three dots beside it</li>
<li>block the person, or remove them from your list.</li>
</ul>

<h2>If someone pressures you</h2>
<p>Nobody has a right to know where you are, see your diary or decide who you talk to. That includes a boyfriend, girlfriend, friend or someone in your family who makes you feel scared or watched. It isn’t your fault.</p>
<ul>
<li><strong>TasteDiary doesn’t show anyone where you are now.</strong> But the visits you share say where you’ve been. You can log a visit without putting it in any list.</li>
<li><strong>If someone else made the list,</strong> they can take your visits and comments out of it, but they can’t change your diary. You can leave at any time.</li>
<li><strong>If someone may be using your account,</strong> open Settings, then Devices, and sign out any you don’t know.</li>
<li><strong>If leaving or blocking could make them angry,</strong> talk to someone you trust first. Childline can help you plan it.</li>
</ul>
<p>If someone asks you for sexual photos, or talks to you about sex, and you’re under 18, you can tell the police’s child protection team at <a href="https://www.ceop.police.uk/Safety-Centre/">CEOP</a>. If you’re in danger, call 999.</p>

<h2>If your photo is hidden</h2>
<p>A computer checks shared photos and profile photos for nudity before other people see them. It can get it wrong, for example with a beach photo. You still see your photo, and the app says beside it that others can’t. If we got it wrong, tap “Ask us to look again” there, and send the message.</p>

<h2>If you don’t agree with us</h2>
<p>Tell us if we removed something of yours or closed your account, or if you reported something and we left it. Say what happened and why you disagree. We’ll look again and tell you what we decide.</p>

<h2>How to complain or ask for help</h2>
<p>Open Settings, then Contact us. Or write to <a href="mailto:tastediary@lucasgomes.dev">tastediary@lucasgomes.dev</a>. You don’t need an account, and an adult can write for you.</p>
<p>You can complain about anything: how we handled a report, how we keep people safe, or your privacy. The <a href="/terms">Terms and Conditions</a> say what isn’t allowed, and the <a href="/privacy">privacy policy</a> says who sees what.</p>

<h2>For parents and other adults</h2>
<ul>
<li>TasteDiary is a diary of places to eat and drink. It’s for people of 13 and over. We don’t check ages.</li>
<li>A diary is private until its owner puts a visit in a list they share. There are no private messages, but people can comment on what is in a shared list.</li>
<li>Look together at who is in each list, and whether it’s public. Public lists show a name, a photo, and the places someone has been.</li>
<li>If a child under 13 has an account, write to us and we’ll delete it.</li>
<li>You can report something for a child by writing to us. Say which list it’s in and who posted it. Please don’t send us sexual pictures of a child: tell the police instead.</li>
<li>If you’re worried about a child, the NSPCC can advise you on <a href="tel:08088005000">0808 800 5000</a>. In danger, call 999.</li>
</ul>
</main>
</body>
</html>
`;
