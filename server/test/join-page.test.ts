import { afterEach, expect, it, vi } from "vite-plus/test";
import app from "../../app/app.json";
import { newKey } from "../src/keys.ts";
import { request } from "./people.ts";

afterEach(() => {
	vi.restoreAllMocks();
});

const open = async () => {
	const response = await request("GET", "/join");
	return { response, html: await response.text() };
};

/** Runs the page's own script as a browser would, at this address, and says what then shows. */
async function visit(hash: string) {
	const { html } = await open();
	const script = /<script[^>]*>([^]*)<\/script>/.exec(html)?.[1];
	const parts: Record<string, { hidden?: boolean; href?: string }> = {
		whole: {},
		broken: {},
		open: {},
	};
	const location = { hash };
	let onChange: (() => void) | undefined;
	// The page is our own, and only a browser would run this otherwise.
	// oxlint-disable-next-line typescript/no-unsafe-call
	new Function("document", "location", "addEventListener", script ?? "")(
		{ getElementById: (id: string) => parts[id] },
		location,
		(_: string, then: () => void) => {
			onChange = then;
		},
	);
	const go = (next: string) => {
		location.hash = next;
		onChange?.();
	};
	return { parts, go };
}

it("may not send anything anywhere, or be found by a search", async () => {
	const { response, html } = await open();
	expect(response.status).toBe(200);
	expect(response.headers.get("Content-Type")).toMatch(/^text\/html/);
	const nonce = /<script nonce="([\w-]{43})">/.exec(html)?.[1];
	expect(response.headers.get("Content-Security-Policy")).toBe(
		`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; ` +
			"base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
	);
	expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
	expect(response.headers.get("X-Robots-Tag")).toContain("noindex");
	expect(response.headers.get("Cache-Control")).toBe("no-store, no-transform");
	// No picture, font, script or link from anywhere else.
	expect(html).not.toMatch(/https?:|\ssrc=|<link/);
	expect((await open()).html).not.toContain(nonce);
});

it("passes a whole code to the app, at the address the app answers to", async () => {
	const code = newKey();
	const { parts } = await visit(`#${code}`);
	expect(parts).toMatchObject({ whole: { hidden: false }, broken: { hidden: true } });
	expect(parts.open?.href).toBe(`${app.expo.scheme}://join?code=${code}`);
});

it("says so when the code is missing or isn't one", async () => {
	for (const hash of ["", "#", "#abc", `#${newKey()}x`, `#${newKey().slice(1)}&`]) {
		const { parts } = await visit(hash);
		expect(parts).toMatchObject({ whole: { hidden: true }, broken: { hidden: false } });
		expect(parts.open?.href).toBeUndefined();
	}
});

it("follows a second link opened in the same tab", async () => {
	const [first, second] = [newKey(), newKey()];
	const { parts, go } = await visit(`#${first}`);
	go(`#${second}`);
	expect(parts.open?.href).toContain(second);
	go("");
	expect(parts.whole?.hidden).toBe(true);
});

it("logs nothing when a page or an invitation is opened", async () => {
	const logs = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
		vi.spyOn(console, level),
	);
	await open();
	await request("GET", `/invitations/${newKey()}`);
	await request("POST", "/invitations/look", undefined, { code: newKey() });
	for (const log of logs) {
		expect(log).not.toHaveBeenCalled();
	}
});
