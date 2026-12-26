import { env } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import { join, person, request } from "./people.ts";
import type { Person } from "./people.ts";

type Entries = {
	entries: Array<{
		personId: string;
		id: string;
		body: { note?: string; place: { name: string } };
		comments: Array<{ id: string; words: string }>;
		reactions: Array<unknown>;
	}>;
	guests: Array<{ id: string; name: string }>;
};
const position = { latitude: 57, longitude: -4 };
const send = async (who: Person, id: string, list: string, more: object = {}) =>
	expect(
		await who.status("POST", "/diary/changes", {
			changes: [
				{
					id,
					kind: "visit",
					changedAt: 1,
					body: {
						place: { name: "The Shit Shovel", kind: "Coffee", overtureId: id, position },
						visitedOn: "2026-12-20",
						score: 9,
						dishes: [],
						photos: [],
						people: [],
						lists: [list],
						...more,
					},
				},
			],
		}),
	).toBe(204);
const inside = async (who: Person, list: string) =>
	(await who.call("GET", `/lists/${list}/entries`)).json<Entries>();
const outside = async (who: Person, list: string) =>
	(await who.call("GET", `/public/lists/${list}`)).json<Entries>();
const say = async (who: Person, list: string, author: Person, entry: string, words: string) => {
	const id = crypto.randomUUID();
	const path = `/lists/${list}/people/${author.id}/entries/${entry}/comments/${id}`;
	expect(await who.status("PUT", path, { words })).toBe(204);
	return id;
};
const report = (who: Person, body: object, id: string = crypto.randomUUID()) =>
	who.status("PUT", `/reports/${id}`, body);
const block = async (who: Person, other: Person) =>
	expect(await who.status("PUT", `/blocks/${other.id}`)).toBe(204);

/** Kim's list, with Alex and Sam in it, and one visit from each of them. */
async function together(audience = "people") {
	const [kim, alex, sam] = [await person("Kim"), await person("Alex"), await person("Sam")];
	const list = await kim.make("Us", audience);
	for (const who of [alex, sam]) {
		expect(await join(who, await kim.link(list))).toBe(200);
	}
	await send(alex, "a", list);
	await send(sam, "s", list);
	return { kim, alex, sam, list };
}

it("keeps two people apart in someone else's list, both ways, until it's undone", async () => {
	const { kim, alex, sam, list } = await together();
	await say(sam, list, alex, "a", "From Sam");
	await say(kim, list, alex, "a", "From Kim");
	await block(alex, sam);
	expect(await (await alex.call("GET", "/blocks")).json()).toEqual({
		people: [{ id: sam.id, name: "Sam" }],
	});
	// Sam isn't told.
	expect(await (await sam.call("GET", "/blocks")).json()).toEqual({ people: [] });

	const { entries } = await inside(alex, list);
	expect(entries.map(({ id }) => id)).toEqual(["a"]);
	expect(entries[0]?.comments).toMatchObject([{ words: "From Kim" }]);
	expect((await inside(sam, list)).entries.map(({ id }) => id)).toEqual(["s"]);
	expect((await inside(kim, list)).entries).toHaveLength(2);
	for (const [who, other] of [
		[alex, sam],
		[sam, alex],
	] as const) {
		const people = (await who.read()).lists[0]?.people.map(({ id }) => id);
		expect(people?.toSorted()).toEqual([kim.id, who.id].toSorted());
		const entry = other === alex ? "a" : "s";
		const path = `/lists/${list}/people/${other.id}/entries/${entry}`;
		expect(await who.status("PUT", `${path}/comments/x-${who.id}`, { words: "Hi" })).toBe(404);
		expect(await who.status("PUT", `${path}/reactions/yum`)).toBe(404);
	}

	expect(await alex.status("DELETE", `/blocks/${sam.id}`)).toBe(204);
	expect((await inside(alex, list)).entries).toHaveLength(2);
});

it("takes both out of each other's lists, and lets neither back in", async () => {
	const [alex, sam] = [await person("Alex"), await person("Sam")];
	const [hers, his] = [await alex.make("Hers"), await sam.make("His")];
	await join(sam, await alex.link(hers));
	await join(alex, await sam.link(his));
	await send(sam, "s", hers);
	await send(alex, "a", his);
	await block(alex, sam);
	expect((await alex.read()).lists.map(({ id }) => id)).toEqual([hers]);
	expect((await sam.read()).lists.map(({ id }) => id)).toEqual([his]);
	expect((await inside(alex, hers)).entries).toEqual([]);
	expect(await join(sam, await alex.link(hers))).toBe(404);
	expect(await alex.status("PUT", `/lists/${hers}/people/${sam.id}`)).toBe(404);

	// Undoing it doesn't put anyone back.
	await alex.status("DELETE", `/blocks/${sam.id}`);
	expect((await alex.read()).lists.map(({ id }) => id)).toEqual([hers]);
	expect(await join(sam, await alex.link(hers))).toBe(200);
});

it("hides public lists, profiles and what was said in public from each other", async () => {
	const { kim, alex, sam, list } = await together("public");
	const eve = await person("Eve");
	await sam.status("PUT", `/lists/${list}/shown`, { shown: true });
	await alex.status("PUT", `/lists/${list}/shown`, { shown: true });
	await say(eve, list, alex, "a", "From Eve");
	const search = `/public/lists?latitude=57&longitude=-4&km=5`;
	const found = async (who: Person) =>
		(await (await who.call("GET", search)).json<{ lists: Array<{ id: string }> }>()).lists.some(
			({ id }) => id === list,
		);
	expect(await found(eve)).toBe(true);

	await block(sam, eve);
	expect((await outside(eve, list)).entries.map(({ id }) => id)).toEqual(["a"]);
	expect(await eve.status("GET", `/public/people/${sam.id}`)).toBe(404);
	expect((await inside(sam, list)).guests).toEqual([]);
	expect((await inside(alex, list)).guests).toMatchObject([{ id: eve.id }]);

	await block(eve, kim);
	expect(await found(eve)).toBe(false);
	expect(await eve.status("GET", `/public/lists/${list}`)).toBe(404);
	expect((await inside(kim, list)).entries.flatMap(({ comments }) => comments)).toEqual([]);
});

it("hides what someone reported from them only, and keeps what it said", async () => {
	const { kim, alex, sam, list } = await together();
	const comment = await say(sam, list, alex, "a", "Unkind");
	const about = { reason: "unkind", personId: sam.id, listId: list };
	const id = crypto.randomUUID();
	const sent = { ...about, entryId: "a", commentId: comment };
	expect(await report(alex, sent, id)).toBe(204);
	expect(await report(alex, sent, id)).toBe(204);
	expect(await report(alex, { ...about, entryId: "s" })).toBe(204);
	expect(await report(alex, { reason: "spam", personId: sam.id })).toBe(204);
	const mine = (await inside(alex, list)).entries;
	expect(mine.map(({ id: entry }) => entry)).toEqual(["a"]);
	expect(mine[0]?.comments).toEqual([]);
	expect((await inside(kim, list)).entries).toHaveLength(2);

	await sam.status("DELETE", `/lists/${list}/comments/${comment}`);
	const { results } = await env.DB.prepare(
		"SELECT reason, words FROM reports WHERE person_id = ? ORDER BY rowid",
	)
		.bind(sam.id)
		.all();
	expect(results).toEqual([
		{ reason: "unkind", words: "Unkind" },
		{ reason: "unkind", words: null },
		{ reason: "spam", words: "Sam" },
	]);
});

it("turns down reports that make no sense, of nobody, of oneself or too many", async () => {
	const { alex, sam, list } = await together();
	const good = { reason: "other", personId: sam.id };
	expect(await report(alex, { ...good, reason: "bored" })).toBe(400);
	expect(await report(alex, { reason: "other" })).toBe(400);
	expect(await report(alex, { ...good, listId: 3 })).toBe(400);
	expect(await report(alex, { ...good, personId: "nobody" })).toBe(404);
	expect(await report(alex, { ...good, personId: alex.id })).toBe(404);
	expect(await report(alex, { ...good, listId: list })).toBe(400);
	expect(await report(alex, { ...good, entryId: "s" })).toBe(400);
	expect(await report(alex, { ...good, commentId: "x" })).toBe(400);
	expect(await alex.status("PUT", `/blocks/${alex.id}`)).toBe(404);
	expect(await alex.status("PUT", "/blocks/nobody")).toBe(404);
	await env.DB.prepare(
		`INSERT INTO reports (id, reporter_id, person_id, reason)
		SELECT ?1 || value, ?1, ?2, 'other' FROM json_each(?3)`,
	)
		.bind(alex.id, sam.id, JSON.stringify(Array.from({ length: 10 }, (_, index) => index)))
		.run();
	expect(await report(alex, good)).toBe(204);
	expect(await report(alex, { ...good, listId: list, entryId: "s" })).toBe(429);
	for (const path of ["/blocks", "/blocks/x", "/reports/x"]) {
		expect((await request(path === "/blocks" ? "GET" : "PUT", path)).status).toBe(401);
	}
});

it("softens the worst words where everyone can read them, but not names of places", async () => {
	const [alex, eve] = [await person("Alex"), await person("Eve")];
	const [open, closed] = [await alex.make("Shit pubs", "public"), await alex.make("Shit pubs")];
	for (const list of [open, closed]) {
		await send(alex, `v-${list}`, list, { note: "Fucking good", noteShared: true });
		await say(alex, list, alex, `v-${list}`, "Not shit");
	}
	const seen = await outside(eve, open);
	expect(seen).toMatchObject({ name: "Shi* pubs" });
	for (const { entries } of [seen, await inside(alex, open)]) {
		expect(entries[0]).toMatchObject({
			body: { note: "Fuc*ing good", place: { name: "The Shit Shovel" } },
			comments: [{ words: "Not shi*" }],
		});
	}
	expect((await inside(alex, closed)).entries[0]).toMatchObject({
		body: { note: "Fucking good" },
		comments: [{ words: "Not shit" }],
	});
});
