import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import app from "../src/index.ts";

const version = "2026-12-23-1015";
const square = { places: [["made-up", "Test Café", "Coffee", "1 Example St", -2.2, 53.4, 0.9]] };

const ask = (path: string, init?: RequestInit) =>
	exports.default.fetch(`https://example.com/places/${path}`, init);

async function gzip(text: string) {
	const body = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
	return new Response(body).arrayBuffer();
}

afterEach(() => {
	vi.restoreAllMocks();
});

beforeEach(async () => {
	const about = JSON.stringify({ version });
	await env.PLACES.put(`versions/${version}/4045-2651.json`, await gzip(JSON.stringify(square)));
	await env.PLACES.put(`versions/${version}/about.json`, about);
	await env.PLACES.put("current.json", about);
});

it("names the current version, and lets it be kept only briefly", async () => {
	const response = await ask("current");
	expect(await response.json()).toEqual({ version });
	expect(response.headers.get("Cache-Control")).toBe("public, max-age=3600");
});

it("says so when nothing has been published", async () => {
	await env.PLACES.delete("current.json");
	const response = await ask("current");
	expect(response.status).toBe(503);
	expect(response.headers.get("Cache-Control")).toBe("no-store");
});

it("hands out a square, compressed once, to be kept for good", async () => {
	const response = await ask(`${version}/4045-2651`);
	expect(response.status).toBe(200);
	expect(response.headers.get("Cache-Control")).toContain("immutable");
	expect(response.headers.get("Content-Encoding")).toBe("gzip");
	// Reading it undoes one compression. A second one would leave nonsense here.
	expect(await response.json()).toEqual(square);
});

it("answers a square with no places with an empty list", async () => {
	const response = await ask(`${version}/4000-2600`);
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({ places: [] });
	expect(response.headers.get("Cache-Control")).toContain("immutable");
});

it("doesn't let anyone keep an empty answer for a version that isn't there", async () => {
	const response = await ask("2020-01-01-0000/4045-2651");
	expect(response.status).toBe(404);
	expect(response.headers.get("Cache-Control")).toBe("no-store");
});

it.each(["8192-1", "4045", "-1-5", "04045-2651", "about", "4045-2651.json", "..%2F..%2Fcurrent"])(
	"refuses the square name %s",
	async (name) => {
		const response = await ask(`${version}/${name}`);
		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({ error: "invalid_square" });
	},
);

it("can't be written to", async () => {
	const response = await ask(`${version}/4045-2651`, { method: "PUT", body: "{}" });
	expect(response.status).toBe(404);
});

it("logs nothing when a square fails, because its address says where someone is", async () => {
	const logs = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
		vi.spyOn(console, level).mockImplementation(() => undefined),
	);
	vi.spyOn(env.PLACES, "get").mockRejectedValue(new Error("no such luck with 4045-2651"));
	const response = await app.request(`/places/${version}/4045-2651`, {}, env);
	expect(response.status).toBe(500);
	expect(response.headers.get("Cache-Control")).toBe("no-store");
	expect(await response.json()).toEqual({ error: "server_error" });
	for (const log of logs) {
		expect(log).not.toHaveBeenCalled();
	}
});

it("still logs a failure that says nothing about where anyone is", async () => {
	const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
	vi.spyOn(env.PLACES, "get").mockRejectedValue(new Error("the bucket is down"));
	const response = await app.request("/places/current", {}, env);
	expect(response.status).toBe(500);
	expect(log).toHaveBeenCalledOnce();
});
