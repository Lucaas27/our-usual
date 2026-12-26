import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import app from "../../app/app.json";
import { newKey } from "../src/keys.ts";
import { request } from "./people.ts";

const own = "https://tastediary.lucasgomes.dev";
const old = "https://tastediary.lucasggomees.workers.dev";

beforeEach(async () => {
	await env.PLACES.put("current.json", "{}");
	await env.PLACES.put("versions/2026-12-23-1015/about.json", "{}");
});
afterEach(() => {
	vi.restoreAllMocks();
});

const answer = async (method: string, address: string) => {
	const response = await request(method, address);
	return { status: response.status, error: (await response.json<{ error?: string }>()).error };
};

it.each([
	["GET", "/places/current"],
	["GET", "/places/2026-12-23-1015/4045-2651"],
	["HEAD", "/places/current"],
	["GET", "/places"],
	["GET", `/invitations/${newKey()}`],
	["POST", `/invitations/${newKey()}/join`],
	["GET", "/public/lists?latitude=53&longitude=-2&km=5"],
	["GET", "/public/dishes?place=x"],
])("never answers %s %s on our own address, and logs nothing", async (method, path) => {
	const logs = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
		vi.spyOn(console, level),
	);
	for (const host of [own, "https://TasteDiary.lucasgomes.dev.", "https://new.lucasgomes.dev"]) {
		const response = await request(method, `${host}${path}`);
		expect(response.status).toBe(404);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		if (method !== "HEAD") {
			expect(await response.json()).toEqual({ error: "wrong_address" });
		}
	}
	for (const log of logs) {
		expect(log).not.toHaveBeenCalled();
	}
});

it("keeps answering all of them on workers.dev, for the map and for older apps", async () => {
	for (const path of ["/places/current", "/places/2026-12-23-1015/4045-2651"]) {
		expect((await request("GET", `${old}${path}`)).status).toBe(200);
	}
	expect(await answer("GET", `${old}/invitations/${newKey()}`)).toEqual({
		status: 404,
		error: "no_invitation",
	});
	for (const path of ["/public/lists?latitude=53&longitude=-2&km=5", "/public/dishes?place=x"]) {
		expect(await answer("GET", `${old}${path}`)).toEqual({ status: 401, error: "signed_out" });
	}
});

it("answers the same questions on our own address when they come in a body", async () => {
	expect(await answer("POST", `${own}/invitations/look`)).toEqual({
		status: 404,
		error: "no_invitation",
	});
	for (const path of ["/invitations/join", "/public/lists/search", "/public/dishes"]) {
		expect(await answer("POST", `${own}${path}`)).toEqual({ status: 401, error: "signed_out" });
	}
	expect((await request("GET", `${own}/health`)).status).toBe(200);
});

const strict = async (address: string) =>
	(await request("GET", address)).headers.get("Strict-Transport-Security");
it("asks for encryption on everything at our own address, and on the web pages at the old one", async () => {
	for (const path of ["/health", "/me", "/privacy", "/nope", "/places/current"]) {
		expect(await strict(`${own}${path}`)).toBe("max-age=31536000");
	}
	expect(await strict(`${old}/join`)).toBe("max-age=31536000");
	expect(await strict(`${old}/health`)).toBeNull();
});

it("tells iPhones that invitations open our app, and nothing else does", async () => {
	const response = await request("GET", `${own}/.well-known/apple-app-site-association`);
	expect(response.status).toBe(200);
	expect(response.headers.get("Content-Type")).toBe("application/json");
	expect(await response.json()).toEqual({
		applinks: {
			details: [
				{
					appIDs: [`LT44KP8XJX.${app.expo.ios.bundleIdentifier}`],
					components: [{ "/": "/join" }],
				},
			],
		},
	});
	expect(app.expo.ios.associatedDomains).toEqual([`applinks:${new URL(own).hostname}`]);
});
