import { expect, it } from "vite-plus/test";
import { request } from "./people.ts";

it("shows the privacy policy to anyone, and runs nothing", async () => {
	const response = await request("GET", "/privacy");
	const html = await response.text();
	expect(response.status).toBe(200);
	expect(response.headers.get("Content-Type")).toMatch(/^text\/html/);
	expect(html).toContain("<h1>Privacy in TasteDiary</h1>");
	expect(html).toContain("mailto:tastediary@lucasgomes.dev");
	// Cloudflare may not swap that address for a script, which this page wouldn't run.
	expect(response.headers.get("Cache-Control")).toContain("no-transform");
	const nonce = /<style nonce="([\w-]{43})">/.exec(html)?.[1];
	expect(response.headers.get("Content-Security-Policy")).toBe(
		`default-src 'none'; style-src 'nonce-${nonce}'; ` +
			"base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
	);
	expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
	expect(html).not.toMatch(/<script|<link|\ssrc=/);
});

// What the page says must be what the code does. docs/privacy-promises.md names the code for each.
it.each([
	"The model of each device you’re signed in on, such as iPhone 17, and the day it was last used.",
	"<strong>The Terms and Conditions.</strong> When you accepted them, and which version.",
	"that we stopped you from sharing and when, if we did.",
	"it also keeps a copy of what others could see of the visit or profile, with its photos.",
	"They wait for the first three days of a new account.",
	"once two people have reported that visit, and your own photo once two people have reported you, until a person has looked.",
	"you can choose to add details of the problem: what kind it was, and where in the app’s code.",
	"If you comment or react on a public list, your name and photo show with it.",
	"can see the same in a public list. They see the month of each visit, not the day. If you joined",
	"The month you joined shows on your profile in public lists.",
	"and places you want to try, with the link to where you saw them.",
	"Links you saved with a place stay private to you.",
	"comments, reactions, and the places to try you say you’re interested in.",
	"They also see the places to try you put there, and which ones you say you’re interested in. Nobody outside the list sees either.",
	"An unused invitation link is kept as a scrambled code, works for one person once, and expires after 14 days. A list can have up to 20 unused links.",
	"We keep counts for the current UTC day so one person can send you up to 20 notifications, and everyone together up to 60. Counts from earlier days are deleted.",
	"It also tells you when a place you want to try is near. That is worked out on your phone.",
	"<strong>Phones signed in to an account you delete:</strong> up to a year.",
	"a scrambled code of how you signed in stays after that, with the day you left, until we lift the ban.",
	"The copy of a visit or profile goes within a day of us dealing with the report.",
	"<strong>Child sexual abuse: if we have to report it to the National Crime Agency, we keep it, what we know about the account, and what it did in the two weeks before, for a year, even if the account is deleted.</strong> The law requires this. We keep the reference of the report for five years.",
	"If someone reports that a child may be in danger, we keep a copy of what was reported and the account’s details for up to 7 days, even if the account is deleted, so that we can look into it.",
	"<strong>Because the law tells us to:</strong> reporting the sexual abuse of children, and answering the authorities.",
	"You can download your diary yourself, with its photos, in Settings.",
	"Cloudflare keeps records of traffic to our server, with the address asked for and your internet address, for up to 31 days.",
	"<strong>GitHub</strong> makes a safety copy of our database each night. One of its computers holds the copy, without photos, for a few minutes, puts it in Cloudflare’s storage and deletes it. This may happen outside the UK.",
	"We’ll confirm that we have your complaint within 30 days, and usually much sooner. We’ll look into it and tell you what we found.",
	"it asks our server for an area about 3 km across, never your exact position. We keep no record of which one.",
	"When you accept the Terms and Conditions, you also say that you’re 13 or over.",
	"When you share a photo, or add one to your profile, a computer checks it for nudity and sexual content before other people can see it. Google does the check, and it may take place outside the UK. If a photo is flagged, other people can’t see it, and you can ask us to look again. The check can make mistakes. We also check photos you shared before this began. People can still see those until they are checked.",
	"<strong>Google</strong> also checks photos you share, and your profile photo. We send only the photo, not your name. Google doesn’t store it or use it to train its systems.",
	"The result of the check on each photo, and whether you asked us to look again.",
	"A computer decides two things about you by itself. One is the photo check below. The other is whether your photos wait before everyone can see them in public lists.",
	"The people in your lists still see them once they’ve been checked.",
])("promises: %s", async (sentence) => {
	expect(await (await request("GET", "/privacy")).text()).toContain(sentence);
});

it("no longer says that no computer makes decisions", async () => {
	expect(await (await request("GET", "/privacy")).text()).not.toContain("No computer");
});
