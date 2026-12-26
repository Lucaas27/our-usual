import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import app from "../src/index.ts";
import { person, request } from "./people.ts";

afterEach(() => {
	vi.restoreAllMocks();
});

beforeEach(async () => {
	await env.PLACES.put("current.json", "{}");
});

it("says it is healthy, and which version it is", async () => {
	const response = await exports.default.fetch("https://example.com/health");
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({ ok: true, version: env.VERSION.id });
});

const status = async () => (await app.request("/health", {}, env)).status;
it("is not healthy when its files can't be reached", async () => {
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	for (const bucket of [env.PLACES, env.PHOTOS]) {
		const head = vi.spyOn(bucket, "head").mockRejectedValue(new Error("down"));
		expect(await status()).toBe(500);
		head.mockRestore();
		expect(await status()).toBe(200);
	}
	await env.PLACES.delete("current.json");
	expect(await status()).toBe(500);
});

it("answers an unknown address with a plain 404", async () => {
	const response = await exports.default.fetch("https://example.com/nope");
	expect(response.status).toBe(404);
	expect(await response.json()).toEqual({ error: "not_found" });
});

it("hides the details when the database fails", async () => {
	const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
	vi.spyOn(env.DB, "prepare").mockImplementation(() => {
		throw new Error("private detail");
	});
	const response = await app.request("/health", {}, env);
	expect(response.status).toBe(500);
	expect(await response.text()).toBe('{"error":"server_error"}');
	expect(log).toHaveBeenCalledOnce();
});

it("logs nothing about an address that holds something private", async () => {
	const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
	const alex = await person("Alex");
	const prepare = env.DB.prepare.bind(env.DB);
	vi.spyOn(env.DB, "prepare").mockImplementation((sql) => {
		if (!sql.includes("FROM sessions")) {
			throw new Error("private detail");
		}
		return prepare(sql);
	});
	for (const [method, path] of [
		["GET", "/invitations/secret-code"],
		["POST", "/invitations/secret-code/join"],
		["GET", "/public/lists?latitude=53.4&longitude=-2.2&km=5"],
		["GET", "/public/dishes?place=x"],
	] as const) {
		const response = await request(method, path, alex.key);
		expect([path, response.status]).toEqual([path, 500]);
		expect(await response.json()).toEqual({ error: "server_error" });
	}
	expect(log).not.toHaveBeenCalled();
	expect(await alex.status("GET", "/public/lists/x")).toBe(500);
	expect(log).toHaveBeenCalledOnce();
});

it.each(["/join", "/privacy", "/terms", "/help"])(
	"asks browsers to open %s only with encryption",
	async (path) => {
		const response = await app.request(path, { headers: { "CF-Connecting-IP": path } }, env);
		expect(response.status).toBe(200);
		expect(response.headers.get("Strict-Transport-Security")).toBe("max-age=31536000");
		expect(response.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
	},
);
