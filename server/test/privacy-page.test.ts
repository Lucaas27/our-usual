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
	"<strong>Phones signed in to an account you delete:</strong> up to a year.",
	"a scrambled code of how you signed in stays after that, with the day you left, until we lift the ban.",
	"The copy of a visit or profile goes within a day of us dealing with the report.",
	"You can download your diary yourself, with its photos, in Settings.",
	"Cloudflare keeps records of traffic to our server, with the address asked for and your internet address, for up to 31 days.",
	"it asks our server for an area about 3 km across, never your exact position. We keep no record of which one.",
	"When you accept the Terms and Conditions, you also say that you’re 13 or over.",
])("promises: %s", async (sentence) => {
	expect(await (await request("GET", "/privacy")).text()).toContain(sentence);
});

it("no longer says that no computer makes decisions", async () => {
	expect(await (await request("GET", "/privacy")).text()).not.toContain("No computer");
});
