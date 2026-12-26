import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import app from "../src/index.ts";
import { person } from "./people.ts";

afterEach(() => vi.restoreAllMocks());
beforeEach(async () => {
	await env.PLACES.put("current.json", "{}");
});

const ask = async (path: string, from: string, method = "GET") =>
	app.request(path, { method, headers: { "CF-Connecting-IP": from } }, env);
const code = (from: string) => ask("/sign-in/code", from, "POST");
const refused = { success: false };

/** The counts start again with each minute, so ask for more than two minutes' worth. */
async function statuses(times: number, one: (n: number) => Promise<Response>) {
	const all: Array<number> = [];
	for (let n = 0; n < times; n += 1) {
		all.push((await one(n)).status);
	}
	return all;
}

it("counts every address in one IPv6 network together", async () => {
	const all = await statuses(25, (n) => code(`2001:db8:0:7:${n.toString(16)}::1`));
	expect(all.slice(0, 10)).toEqual(Array(10).fill(200));
	expect(all).toContain(429);
	expect((await code("2001:db8:0:8::1")).status).toBe(200);
});

it.each([
	["2001:db8::1", "2001:db8:0:0"],
	["2001:0DB8:0000:0000:ffff::", "2001:db8:0:0"],
	["2001:db8:1:2:3:4:5:6", "2001:db8:1:2"],
	["::1", "0:0:0:0"],
	["192.0.2.7", "192.0.2.7"],
	["::ffff:192.0.2.7", "192.0.2.7"],
])("counts %s as %s", async (from, key) => {
	const limit = vi.spyOn(env.PLACES_LIMIT, "limit");
	await ask("/places/current", from);
	expect(limit).toHaveBeenCalledExactlyOnceWith({ key });
});

it("refuses a flood of map requests, while everyone else carries on", async () => {
	const sam = await person("Sam");
	const all = await statuses(650, () => ask("/places/current", "192.0.2.1"));
	// 33 moves of the map to somewhere new, of nine squares each.
	expect(all.slice(0, 297)).toEqual(Array(297).fill(200));
	expect(all).toContain(429);
	expect(await sam.status("GET", "/me")).toBe(200);
	expect((await ask("/places/current", "192.0.2.2")).status).toBe(200);
});

it.each(["/health", "/join", "/privacy", "/help"])(
	"limits how often one address opens %s",
	async (path) => {
		const all = await statuses(130, () => ask(path, "192.0.2.3"));
		expect(all.slice(0, 60)).toEqual(Array(60).fill(200));
		expect(all).toContain(429);
	},
);

it("asks nothing of the database or the files once /health is refused, and never says ok", async () => {
	vi.spyOn(env.PAGE_LIMIT, "limit").mockResolvedValue(refused);
	const asked = [
		vi.spyOn(env.DB, "prepare"),
		vi.spyOn(env.PLACES, "head"),
		vi.spyOn(env.PHOTOS, "head"),
	];
	const response = await ask("/health", "192.0.2.4");
	expect(response.status).toBe(429);
	expect(response.headers.get("Cache-Control")).toBe("no-store");
	expect(await response.json()).toEqual({ error: "too_many_tries" });
	for (const one of asked) {
		expect(one).not.toHaveBeenCalled();
	}
});

it("notices at once when the database stops, however recently it was well", async () => {
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	expect((await ask("/health", "192.0.2.5")).status).toBe(200);
	vi.spyOn(env.DB, "prepare").mockImplementation(() => {
		throw new Error("down");
	});
	expect((await ask("/health", "192.0.2.5")).status).toBe(500);
});

it("logs nothing about a place file, whether it is refused or can't be counted", async () => {
	const logs = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
		vi.spyOn(console, level).mockImplementation(() => undefined),
	);
	const limit = vi.spyOn(env.PLACES_LIMIT, "limit").mockResolvedValue(refused);
	const square = "/places/2026-12-23-1015/4045-2651";
	const response = await ask(square, "192.0.2.6");
	expect(response.status).toBe(429);
	expect(response.headers.get("Cache-Control")).toBe("no-store");
	limit.mockRejectedValue(new Error("no count for 4045-2651"));
	expect((await ask("/places/current", "192.0.2.6")).status).toBe(200);
	for (const log of logs) {
		expect(log).not.toHaveBeenCalled();
	}
});

it("refuses someone who reads public lists faster than a person could, and nobody else", async () => {
	const [sam, alex] = [await person("Sam"), await person("Alex")];
	const list = await alex.make("Cafés", "public");
	const paths = [
		`/public/lists/${list}`,
		"/public/lists?latitude=53&longitude=-2&km=5",
		`/public/people/${alex.id}`,
		"/public/dishes?place=made-up",
	];
	const read = (n: number) => sam.call("GET", paths[n % paths.length] ?? "");
	const all = await statuses(250, read);
	// Two a second for a whole minute is still fine.
	expect(all.slice(0, 120)).not.toContain(429);
	expect(all).toContain(429);
	expect(await alex.status("GET", `/public/lists/${list}`)).toBe(200);
});

it("doesn't count photos in public lists, because one screen shows dozens", async () => {
	const [sam, alex] = [await person("Sam"), await person("Alex")];
	const list = `/public/lists/${await alex.make("Cafés", "public")}`;
	vi.spyOn(env.READ_LIMIT, "limit").mockResolvedValue(refused);
	expect(await sam.status("GET", list)).toBe(429);
	expect(await sam.status("GET", `/public/people/${alex.id}`)).toBe(429);
	// There are no such photos, but they were looked for.
	expect(await sam.status("GET", `${list}/people/${alex.id}/photo`)).toBe(404);
	expect(await sam.status("GET", `${list}/people/${alex.id}/visits/a/photos/1.jpg`)).toBe(404);
});
