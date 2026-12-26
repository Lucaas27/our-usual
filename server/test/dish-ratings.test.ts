import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vite-plus/test";
import app from "../src/index.ts";
import { join, mail, person } from "./people.ts";
import type { Person } from "./people.ts";

// How someone rated a dish is for them alone. These look at everything the server gives anyone else.

/** No other word here has these letters, so finding them anywhere means that a rating got out. */
const secret = "zqx-not-again";
const dishRatings = [
	{ dish: "Miso ramen", rating: secret },
	{ dish: "Gyoza", rating: "loved" },
];
const position = { latitude: 41, longitude: -2 };
const visit = (id: string, lists: Array<string>, more: object = {}, changedAt = 1) => ({
	id,
	kind: "visit",
	changedAt,
	body: {
		place: { name: "Tile Street", kind: "Restaurant", overtureId: "tile-street", position },
		visitedOn: "2026-12-20",
		score: 9,
		wouldGoBack: true,
		dishes: ["Miso ramen", "Gyoza"],
		photos: ["p.jpg"],
		note: "Sit by the window",
		noteShared: true,
		lists,
		...more,
	},
});
const send = async (who: Person, ...changes: Array<unknown>) =>
	expect(await who.status("POST", "/diary/changes", { changes })).toBe(204);
const mine = async (who: Person) =>
	(
		await (
			await who.call("GET", "/diary/changes")
		).json<{ changes: Array<{ id: string; body: object | null }> }>()
	).changes;

beforeEach(() => {
	mail.mockReset().mockResolvedValue({ messageId: "m" });
});

/** Alex rated what they had in a list with Sam, and in one that everyone can read. */
async function shared() {
	const [alex, sam, eve] = [await person("Alex"), await person("Sam"), await person("Eve")];
	const [us, open] = [await alex.make("Us"), await alex.make("Open", "public")];
	expect(await join(sam, await alex.link(us))).toBe(200);
	await send(alex, visit("a", [us, open], { dishRatings }));
	// Two people had these, so they are suggested to others.
	const own = await sam.make("Sam’s", "public");
	await send(sam, visit("s", [own], { dishRatings }));
	const photo = new Uint8Array([0xff, 0xd8, 0xff, 7, 0xff, 0xd9]);
	expect(await alex.status("PUT", "/diary/visits/a/photos/p.jpg", photo)).toBe(204);
	return { alex, sam, eve, us, open };
}

/** Every address that answers a GET, so that a new one is looked at too. */
const addresses = [
	...new Set(app.routes.flatMap(({ method, path }) => (method === "GET" ? [path] : []))),
];

it("gives nobody else a rating, or whether someone would go back, at any address", async () => {
	const { alex, sam, eve, us, open } = await shared();
	const answers = new Map<string, string>();
	for (const who of [sam, eve]) {
		for (const list of [us, open]) {
			const at: Record<string, string> = {
				list,
				person: alex.id,
				visit: "a",
				photo: "p.jpg",
				code: await alex.link(list),
			};
			for (const address of addresses) {
				const path = address.replaceAll(/:(\w+)/g, (_, name: string) => at[name] ?? "x");
				const query = path === "/public/lists" ? "?latitude=41&longitude=-2&km=5" : "";
				const more = path === "/public/dishes" ? "?place=tile-street" : query;
				const response = await who.call("GET", `${path}${more}`);
				answers.set(`${who.id} ${path}`, await response.text());
			}
		}
		for (const [path, body] of [
			["/public/lists/search", { latitude: "41", longitude: "-2", km: "5" }],
			["/public/dishes", { place: "tile-street" }],
			["/invitations/look", { code: await alex.link(us) }],
		] as const) {
			const response = await who.call("POST", path, body);
			expect([path, response.status]).toEqual([path, 200]);
			answers.set(`${who.id} POST ${path}`, await response.text());
		}
	}
	for (const [address, text] of answers) {
		// Sam's own diary has Sam's own.
		if (address === `${sam.id} /diary/changes`) {
			continue;
		}
		for (const word of [secret, "dishRatings", "loved", "wouldGoBack"]) {
			expect([address, text.includes(word)]).toEqual([address, false]);
		}
	}
	// They did get the visit itself, or the above would prove nothing.
	for (const address of [
		`${sam.id} /lists/${us}/entries`,
		`${sam.id} /public/lists/${open}`,
		`${eve.id} /public/lists/${open}`,
	]) {
		expect([address, answers.get(address)]).toEqual([address, expect.stringContaining("Gyoza")]);
	}
	// Alex and Sam both had them, but Eve is the only one that two others are to.
	expect(answers.get(`${eve.id} POST /public/dishes`)).toContain('"people":2');
	expect(answers.get(`${eve.id} /diary/changes`)).toContain('"changes":[]');
});

it("keeps no rating with a report, in what is held for the police, or in the email to us", async () => {
	const { alex, sam, us } = await shared();
	const about = { personId: alex.id, listId: us, entryId: "a", reason: "child_in_danger" };
	const id = crypto.randomUUID();
	expect(await sam.status("PUT", `/reports/${id}`, about)).toBe(204);
	const kept = await env.DB.prepare("SELECT kept FROM reports WHERE id = ?")
		.bind(id)
		.first<string>("kept");
	const { results } = await env.DB.prepare("SELECT body FROM held_things WHERE report_id = ?")
		.bind(id)
		.all<{ body: string }>();
	expect(kept).toContain("Gyoza");
	expect(results.length).toBeGreaterThan(0);
	const all = [kept, JSON.stringify(results), JSON.stringify(mail.mock.calls)].join("\n");
	for (const word of [secret, "dishRatings", "loved", "wouldGoBack"]) {
		expect([word, all.includes(word)]).toEqual([word, false]);
	}
});

it("gives them back to their owner, and lets them go with the visit and the account", async () => {
	const alex = await person("Alex");
	await send(alex, visit("a", [], { dishRatings }), visit("b", [], { dishRatings }));
	// An older app still sends whether they would go back. It stays in their own diary.
	expect(await mine(alex)).toMatchObject([
		{ id: "a", body: { dishRatings, wouldGoBack: true } },
		{ id: "b", body: { dishRatings, wouldGoBack: true } },
	]);
	await send(alex, { id: "a", kind: "visit", changedAt: 2, body: null });
	expect(await mine(alex)).toMatchObject([{ id: "b" }, { id: "a", body: null }]);
	expect(await alex.status("POST", "/me/delete", {})).toBe(204);
	const left = await env.DB.prepare("SELECT count(*) AS n FROM diary WHERE person_id = ?")
		.bind(alex.id)
		.first<number>("n");
	expect(left).toBe(0);
});

it("keeps the ratings when an app that doesn't know them changes the visit", async () => {
	const alex = await person("Alex");
	const ratings = async () => (await mine(alex)).map(({ body }) => body);
	await send(alex, visit("a", [], { dishRatings }));
	await send(alex, visit("a", [], { score: 4 }, 2));
	expect(await ratings()).toMatchObject([{ score: 4, dishRatings }]);
	// One that knows them always says so, also when there are none left.
	await send(alex, visit("a", [], { dishRatings: [] }, 3));
	expect(await ratings()).toMatchObject([{ dishRatings: [] }]);
	await send(alex, visit("a", [], {}, 4), visit("b", [], {}, 4));
	expect(await ratings()).toMatchObject([{ dishRatings: [] }, { score: 9 }]);
	expect((await ratings())[1]).not.toHaveProperty("dishRatings");
	// Deleted is deleted.
	await send(alex, { id: "a", kind: "visit", changedAt: 5, body: null });
	expect((await mine(alex)).find(({ id }) => id === "a")?.body).toBeNull();
});
