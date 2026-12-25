import { env } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import app from "../src/index.ts";

/** Asks a server that supports 1.30.0 and later. */
const ask = (path: string, version?: string, method = "GET") =>
	app.request(
		path,
		{ method, headers: version === undefined ? {} : { "App-Version": version } },
		{ ...env, OLDEST_APP: "1.30.0" },
	);

it.each(["1.29.9", "1.9.0", "0.40.0"])("tells version %s that it is too old", async (version) => {
	for (const path of ["/me", "/diary/changes?since=0", "/places/current"]) {
		const response = await ask(path, version);
		expect(response.status).toBe(426);
		expect(await response.json()).toEqual({ error: "too_old" });
	}
});

it.each(["1.30.0", "1.30.1", "1.100.0", "2.0.0"])("still answers version %s", async (version) => {
	expect((await ask("/me", version)).status).toBe(401);
});

it("still answers versions from before they said which they are, and web browsers", async () => {
	expect((await ask("/me")).status).toBe(401);
	expect((await ask("/me", "not a version")).status).toBe(401);
	expect((await ask("/privacy")).status).toBe(200);
});

it("lets a version that is too old sign out, delete its account and write to us", async () => {
	for (const path of ["/sign-out", "/me/delete"]) {
		expect((await ask(path, "1.0.0", "POST")).status).toBe(401);
	}
	// Without a code, nobody could prove that the account is theirs to delete.
	expect((await ask("/sign-in/code", "1.0.0", "POST")).status).toBe(200);
	expect((await ask("/sign-in", "1.0.0", "POST")).status).toBe(426);
	expect((await ask("/contact", "1.0.0", "POST")).status).toBe(400);
});

it("supports every version until someone raises the oldest", async () => {
	const response = await app.request("/me", { headers: { "App-Version": "0.0.1" } }, env);
	expect(response.status).toBe(401);
});
