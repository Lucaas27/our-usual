import { expect, it } from "vite-plus/test";
import { request } from "./people.ts";

it("shows the privacy policy to anyone, and runs nothing", async () => {
	const response = await request("GET", "/privacy");
	const html = await response.text();
	expect(response.status).toBe(200);
	expect(response.headers.get("Content-Type")).toMatch(/^text\/html/);
	expect(html).toContain("<h1>Privacy in TasteDiary</h1>");
	expect(html).toContain("mailto:tastediary@lucasgomes.dev");
	const nonce = /<style nonce="([\w-]{43})">/.exec(html)?.[1];
	expect(response.headers.get("Content-Security-Policy")).toBe(
		`default-src 'none'; style-src 'nonce-${nonce}'; ` +
			"base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
	);
	expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
	expect(html).not.toMatch(/<script|<link|\ssrc=/);
});
