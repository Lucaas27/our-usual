import { expect, it } from "vite-plus/test";
import { request } from "./people.ts";

const read = async () => (await request("GET", "/help")).text();

it("shows help and safety to anyone, and runs and fetches nothing", async () => {
	const response = await request("GET", "/help");
	const html = await response.text();
	expect(response.status).toBe(200);
	expect(response.headers.get("Content-Type")).toMatch(/^text\/html/);
	expect(html).toContain("<h1>Help and safety</h1>");
	const nonce = /<style nonce="([\w-]{43})">/.exec(html)?.[1];
	expect(response.headers.get("Content-Security-Policy")).toBe(
		`default-src 'none'; style-src 'nonce-${nonce}'; ` +
			"base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
	);
	expect(response.headers.get("Cache-Control")).toContain("no-transform");
	expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
	expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
	// A style attribute would be ignored, because only the style with the nonce counts.
	expect(html).not.toMatch(/<script|<link|<img|\ssrc=|\sstyle=/);
});

it("says what each drawing shows", async () => {
	const drawings = (await read()).match(/<svg[^>]*>/g) ?? [];
	expect(drawings).toHaveLength(2);
	for (const drawing of drawings) {
		expect(drawing).toMatch(/role="img" aria-label="Drawing of .+"/);
	}
});

it.each([
	'<a href="tel:999">999</a>',
	'<a href="tel:08001111">0800 1111</a>',
	'<a href="tel:116123">116 123</a>',
	'<a href="https://www.beateatingdisorders.org.uk/">',
	"within 3 to 5 business days",
	"“A child may be in danger”",
	"“Ask us to look again”",
	"mailto:tastediary@lucasgomes.dev",
	'<a href="/terms">',
	'<a href="/privacy">',
])("tells people about %s", async (words) => {
	expect(await read()).toContain(words);
});
