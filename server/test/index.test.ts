import { env, exports } from "cloudflare:workers";
import { afterEach, expect, it, vi } from "vite-plus/test";
import app from "../src/index.ts";

afterEach(() => {
	vi.restoreAllMocks();
});

it("says it is healthy when the database answers", async () => {
	const response = await exports.default.fetch("https://example.com/health");
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({ ok: true });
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
