import { env } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import { join, person, request } from "./people.ts";
import type { Person } from "./people.ts";

type Entries = {
	entries: Array<{ personId: string; id: string; kind: string; body: { note?: string } }>;
	more: boolean;
};
const place = {
	id: "on-this-phone",
	name: "Noodle Arch",
	kind: "Restaurant",
	address: "1 High Street",
	createdAt: "2026-12-01",
};
const visit = (id: string, lists: Array<string>, changedAt = 1, body: object | null = {}) => ({
	id,
	kind: "visit",
	changedAt,
	body: body && {
		place,
		visitedOn: "2026-12-20",
		score: 9.4,
		wouldGoBack: true,
		dishes: ["Ramen"],
		photos: [],
		people: ["Jo"],
		pricePence: 1850,
		note: "Tell nobody",
		createdAt: "2026-12-20",
		lists,
		...body,
	},
});
const send = async (who: Person, ...changes: Array<unknown>) =>
	expect(await who.status("POST", "/diary/changes", { changes })).toBe(204);
const read = async (who: Person, list: string) =>
	(await (await who.call("GET", `/lists/${list}/entries`)).json<Entries>()).entries;
const ids = async (who: Person, list: string) => (await read(who, list)).map(({ id }) => id);

async function shared() {
	const [alex, sam, eve] = [await person("Alex"), await person("Sam"), await person("Eve")];
	const list = await alex.make();
	await join(sam, await alex.link(list));
	return { alex, sam, eve, list };
}

it("shows a visit only in the lists it was put in", async () => {
	const { alex, sam, list } = await shared();
	const other = await alex.make("Other");
	await send(alex, visit("in", [list]), visit("both", [list, other]), visit("out", []));
	expect(await ids(sam, list)).toEqual(["both", "in"]);
	expect(await ids(alex, other)).toEqual(["both"]);
	expect(await sam.status("GET", `/lists/${other}/entries`)).toBe(404);

	await send(alex, visit("in", [], 2), visit("both", [list], 2), visit("out", [list], 2));
	expect(await ids(sam, list)).toEqual(["both", "out"]);
	// Too old to count.
	expect(await alex.status("POST", "/diary/changes", { changes: [visit("out", [], 1)] })).toBe(200);
	expect(await ids(sam, list)).toEqual(["both", "out"]);
	await send(alex, visit("out", [], 3, null));
	expect(await ids(sam, list)).toEqual(["both"]);
});

it("shares a visit's note only while its author says so", async () => {
	const { alex, sam, list } = await shared();
	const noteOf = async () => (await read(sam, list)).map(({ body }) => body.note);
	await send(alex, visit("a", [list], 1, { note: "Sit by the window", noteShared: true }));
	expect(await noteOf()).toEqual(["Sit by the window"]);
	for (const [index, noteShared] of [false, null, "true", 1].entries()) {
		await send(alex, visit("a", [list], index + 2, { noteShared }));
		expect(await noteOf()).toEqual([undefined]);
	}
	const want = { place, note: "Tell nobody", noteShared: false, lists: [list] };
	await send(alex, visit("a", [], 9), { id: "name:x", kind: "want", changedAt: 1, body: want });
	expect(await noteOf()).toEqual([undefined]);
});

it("never shares a private note, a price, who was there, whether they'd go back, or anything it doesn't know", async () => {
	const { alex, sam, list } = await shared();
	const want = {
		id: "name:café/bar",
		kind: "want",
		changedAt: 1,
		body: {
			place,
			note: "Tell nobody",
			link: "https://example.com/tell-nobody",
			createdAt: "2026-12-01",
			lists: [list],
		},
	};
	await send(alex, visit("a", [list], 1, { mood: "Tell nobody" }), want);
	for (const who of [alex, sam]) {
		const { name, kind, address } = place;
		expect(await read(who, list)).toEqual([
			{
				personId: alex.id,
				id: "a",
				kind: "visit",
				addedAt: expect.any(Number),
				body: {
					place: { name, kind, address },
					visitedOn: "2026-12-20",
					score: 9.4,
					dishes: ["Ramen"],
					photos: [],
				},
				comments: [],
				reactions: [],
			},
			{
				personId: alex.id,
				id: want.id,
				kind: "want",
				addedAt: expect.any(Number),
				body: { place: { name, kind, address } },
				comments: [],
				reactions: [],
				interested: [alex.id],
			},
		]);
	}
});

it("ignores a list the person isn't in, or was only asked to join", async () => {
	const { alex, sam, eve, list } = await shared();
	await send(eve, visit("a", [list, "nonsense"]));
	expect(await ids(alex, list)).toEqual([]);
	const second = await alex.make("Second");
	await alex.status("PUT", `/lists/${second}/people/${sam.id}`);
	await send(sam, visit("b", [second]));
	expect(await ids(alex, second)).toEqual([]);
	expect(await sam.status("GET", `/lists/${second}/entries`)).toBe(404);
	// Saying yes later doesn't share what was sent before.
	await sam.status("POST", `/lists/${second}/join`);
	expect(await ids(alex, second)).toEqual([]);
	expect(await eve.status("GET", `/lists/${list}/entries`)).toBe(404);
	expect((await request("GET", `/lists/${list}/entries`)).status).toBe(401);
});

it("takes someone's visits with them, and doesn't bring them back by itself", async () => {
	const { alex, sam, list } = await shared();
	await send(sam, visit("a", [list]));
	await send(alex, visit("b", [list]));
	await sam.status("DELETE", `/lists/${list}/people/${sam.id}`);
	expect(await ids(alex, list)).toEqual(["b"]);
	expect(await sam.status("GET", `/lists/${list}/entries`)).toBe(404);
	await join(sam, await alex.link(list));
	expect(await ids(alex, list)).toEqual(["b"]);
});

it("never shows a visit of someone who isn't in the list, even if one is left behind", async () => {
	const { alex, eve, list } = await shared();
	await send(eve, visit("a", []));
	const leftBehind = "INSERT INTO list_entries (list_id, person_id, entry_id) VALUES (?, ?, 'a')";
	await env.DB.prepare(leftBehind).bind(list, eve.id).run();
	expect(await ids(alex, list)).toEqual([]);
	await env.DB.prepare("INSERT INTO list_people (list_id, person_id) VALUES (?, ?)")
		.bind(list, eve.id)
		.run();
	expect(await ids(alex, list)).toEqual([]);
});

const change = async (who: Person, list: string, audience: string) =>
	expect(await who.status("PUT", `/lists/${list}`, { name: "Us", audience })).toBe(204);

it("shows its owner only their own while the list is private, and the rest once it's shared again", async () => {
	const { alex, sam, list } = await shared();
	const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 7, 0xff, 0xd9]);
	const want = { id: "name:x", kind: "want", changedAt: 1, body: { place, lists: [list] } };
	await send(alex, visit("a", [list]));
	await send(sam, visit("b", [list], 1, { photos: ["p.jpg"] }), want);
	await sam.call("PUT", "/diary/visits/b/photos/p.jpg", jpeg);
	const photo = `/lists/${list}/people/${sam.id}/visits/b/photos/p.jpg`;
	const at = (who: Person, id: string) => `/lists/${list}/people/${who.id}/entries/${id}`;
	const say = (path: string) =>
		alex.status("PUT", `${path}/comments/${crypto.randomUUID()}`, { words: "Lovely" });
	expect(await alex.status("GET", photo)).toBe(200);

	await change(alex, list, "me");
	expect(await sam.status("GET", `/lists/${list}/entries`)).toBe(404);
	expect(await ids(alex, list)).toEqual(["a"]);
	// Nor what Sam changes in the meantime.
	await send(sam, visit("b", [list], 2, { photos: ["p.jpg"], note: "New", noteShared: true }));
	expect(await ids(alex, list)).toEqual(["a"]);
	expect(await alex.status("GET", photo)).toBe(404);
	expect(await say(at(sam, "b"))).toBe(404);
	expect(await alex.status("PUT", `${at(sam, "b")}/reactions/yum`)).toBe(404);
	expect(await say(at(alex, "a"))).toBe(204);

	await change(alex, list, "people");
	expect((await ids(alex, list)).toSorted()).toEqual(["a", "b", "name:x"]);
	expect(await alex.status("GET", photo)).toBe(200);
});

it("lets go of a private list on a member's side, who can still leave it", async () => {
	const { alex, sam, list } = await shared();
	await send(sam, visit("b", [list]));
	await change(alex, list, "me");
	expect(await sam.read()).toEqual({ lists: [], invitations: [] });
	expect(await sam.status("DELETE", `/lists/${list}/people/${sam.id}`)).toBe(204);
	await change(alex, list, "people");
	expect(await ids(alex, list)).toEqual([]);
	expect((await sam.read()).lists).toEqual([]);
});

it("lets only the owner take out someone else's visit, for good", async () => {
	const { alex, sam, eve, list } = await shared();
	await send(alex, visit("a", [list]));
	await send(sam, visit("b", [list]));
	const path = (who: Person, id: string) => `/lists/${list}/people/${who.id}/entries/${id}`;
	expect(await sam.status("DELETE", path(alex, "a"))).toBe(404);
	expect(await eve.status("DELETE", path(alex, "a"))).toBe(404);
	expect(await alex.status("DELETE", path(sam, "b"))).toBe(204);
	await send(sam, visit("b", [list], 2, { score: 2 }));
	expect(await ids(alex, list)).toEqual(["a"]);
	// Nor does taking it out of the list and putting it in again.
	await send(sam, visit("b", [], 3));
	await send(sam, visit("b", [list], 4));
	expect(await ids(alex, list)).toEqual(["a"]);
	expect(await ids(sam, list)).toEqual(["a"]);
	// It is still in Sam's own diary.
	const own = await (await sam.call("GET", "/diary/changes")).json<{ changes: Array<unknown> }>();
	expect(own.changes).toHaveLength(1);
});

it("keeps out what was taken out when its author comes back to the list", async () => {
	const { alex, sam, list } = await shared();
	await send(sam, visit("b", [list]), visit("c", [list]));
	await alex.status("DELETE", `/lists/${list}/people/${sam.id}/entries/b`);
	const comeBack = async (changedAt: number) => {
		await join(sam, await alex.link(list));
		await send(sam, visit("b", [], changedAt), visit("c", [], changedAt));
		await send(sam, visit("b", [list], changedAt + 1), visit("c", [list], changedAt + 1));
		expect(await ids(alex, list)).toEqual(["c"]);
	};
	await sam.status("DELETE", `/lists/${list}/people/${sam.id}`);
	await comeBack(2);
	await alex.status("DELETE", `/lists/${list}/people/${sam.id}`);
	await comeBack(4);
	await alex.status("PUT", `/blocks/${sam.id}`);
	await alex.status("DELETE", `/blocks/${sam.id}`);
	await comeBack(6);
});

it("deletes what was said about a visit when it is taken out", async () => {
	const { alex, sam, list } = await shared();
	await send(sam, visit("b", [list]));
	await send(alex, visit("a", [list]));
	for (const at of [`${sam.id}/entries/b`, `${alex.id}/entries/a`]) {
		const path = `/lists/${list}/people/${at}`;
		const comment = `${path}/comments/${crypto.randomUUID()}`;
		expect(await sam.status("PUT", comment, { words: "Lovely" })).toBe(204);
		expect(await sam.status("PUT", `${path}/reactions/yum`)).toBe(204);
	}
	await alex.status("DELETE", `/lists/${list}/people/${sam.id}/entries/b`);
	for (const table of ["list_comments", "list_reactions"]) {
		const { results } = await env.DB.prepare(`SELECT entry_id FROM ${table} WHERE list_id = ?`)
			.bind(list)
			.all();
		expect(results).toEqual([{ entry_id: "a" }]);
	}
});

it("shows a photo only through a list that its visit is in", async () => {
	const { alex, sam, eve, list } = await shared();
	const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 7, 0xff, 0xd9]);
	await send(alex, visit("a", [list], 1, { photos: ["p.jpg"] }));
	const photo = `/lists/${list}/people/${alex.id}/visits/a/photos/p.jpg`;
	expect(await (await sam.call("GET", photo)).json()).toEqual({ error: "not_here_yet" });
	await alex.call("PUT", "/diary/visits/a/photos/p.jpg", jpeg);
	const seen = await sam.call("GET", photo);
	expect(new Uint8Array(await seen.arrayBuffer())).toEqual(jpeg);
	expect(seen.headers.get("Cache-Control")).toBe("no-store");
	expect(await eve.status("GET", photo)).toBe(404);
	// A file that is there, but that the visit doesn't name.
	await env.PHOTOS.put(`people/${alex.id}/visits/a/q.jpg`, jpeg);
	expect(await sam.status("GET", photo.replace("p.jpg", "q.jpg"))).toBe(404);
	expect(await sam.status("GET", photo.replace(alex.id, sam.id))).toBe(404);
	await send(alex, visit("a", [], 2, { photos: ["p.jpg"] }));
	expect(await sam.status("GET", photo)).toBe(404);
});

it("sends a long list in pages, without losing or repeating any", async () => {
	const { alex, sam, list } = await shared();
	const all = Array.from({ length: 230 }, (_, index) => `v${String(index).padStart(3, "0")}`);
	for (let from = 0; from < all.length; from += 50) {
		await send(alex, ...all.slice(from, from + 50).map((id) => visit(id, [list])));
	}
	const first = await (await sam.call("GET", `/lists/${list}/entries`)).json<Entries>();
	expect(first.more).toBe(true);
	const last = first.entries.at(-1);
	const rest = await (
		await sam.call("GET", `/lists/${list}/entries?person=${last?.personId}&after=${last?.id}`)
	).json<Entries>();
	expect(rest.more).toBe(false);
	expect([...first.entries, ...rest.entries].map(({ id }) => id)).toEqual(all);
});
