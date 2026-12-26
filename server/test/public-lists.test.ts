import { env } from "cloudflare:workers";
import { expect, it, vi } from "vite-plus/test";
import { join, person, request } from "./people.ts";
import type { Person } from "./people.ts";

type Found = {
	lists: Array<{
		id: string;
		name: string;
		ownerId: string;
		owner: string;
		places: number;
		photos: Array<{ personId: string; id: string; photo: string }>;
	}>;
	more: boolean;
};
type Open = {
	people: Array<{ id: string; name: string }>;
	entries: Array<{
		personId: string;
		id: string;
		body: { note?: string };
		comments: Array<{ id: string; personId: string; words: string }>;
		reactions: Array<{ personId: string; reaction: string }>;
	}>;
	guests: Array<{ id: string; name: string; photo: string | null }>;
};

// Each test has a town of its own, because they share one database.
let towns = 0;
const newTown = () => ({ latitude: 50 + (towns += 1) / 2, longitude: -2 });
type Town = ReturnType<typeof newTown>;

const visit = (
	id: string,
	list: string,
	position: Town,
	more: object = {},
	place: object = {},
) => ({
	id,
	kind: "visit",
	changedAt: 1,
	body: {
		place: { name: `Place ${id}`, kind: "Coffee", overtureId: id, position, ...place },
		visitedOn: "2026-12-20",
		score: 9.4,
		dishes: [],
		photos: [`${id}.jpg`],
		people: ["Jo"],
		pricePence: 1850,
		note: "Tell nobody",
		lists: [list],
		...more,
	},
});
const send = async (who: Person, ...changes: Array<unknown>) =>
	expect(await who.status("POST", "/diary/changes", { changes })).toBe(204);
const browse = async (who: Person, { latitude, longitude }: Town, more = "") => {
	const path = `/public/lists?latitude=${latitude}&longitude=${longitude}&km=5${more}`;
	const response = await who.call("GET", path);
	expect(response.status).toBe(200);
	return response.json<Found>();
};
const look = async (who: Person, list: string) =>
	(await who.call("GET", `/public/lists/${list}`)).json<Open>();
const profile = (who: Person, other: Person) => who.call("GET", `/public/people/${other.id}`);
const change = (who: Person, list: string, audience: string) =>
	who.status("PUT", `/lists/${list}`, { name: "Us", audience });

async function shared(audience: string) {
	const [alex, sam, eve] = [await person("Alex"), await person("Sam"), await person("Eve")];
	const list = await alex.make("Us", audience);
	await join(sam, await alex.link(list));
	const town = newTown();
	await send(alex, visit("a", list, town));
	await send(sam, visit("s", list, town));
	return { alex, sam, eve, list, town };
}

it("finds public lists by town and kind, those with the most places first", async () => {
	const [alex, eve, town] = [await person("Alex"), await person("Eve"), newTown()];
	const [few, many] = [await alex.make("Few", "public"), await alex.make("Many", "public")];
	const far = { ...town, latitude: town.latitude + 0.2 };
	await send(
		alex,
		visit("one", few, town),
		visit("far", few, far),
		visit("two", many, town),
		visit("again", many, town, {}, { overtureId: "two" }),
		visit("pub", many, town, { photos: [] }, { kind: "Pub or bar" }),
		visit("nowhere", many, town, {}, { position: undefined }),
	);
	const { lists, more } = await browse(eve, town);
	expect(more).toBe(false);
	expect(lists).toMatchObject([
		{ id: many, name: "Many", owner: "Alex", ownerId: alex.id, places: 2 },
		{ id: few, name: "Few", places: 1, photos: [{ personId: alex.id, id: "one" }] },
	]);
	expect(lists[0]?.photos.map(({ id }) => id).toSorted()).toEqual(["again", "two"]);
	expect((await browse(eve, town, "&kind=Pub%20or%20bar")).lists).toMatchObject([
		{ id: many, places: 1 },
	]);
	expect((await browse(eve, town, "&kind=Bakery")).lists).toEqual([]);
	expect((await browse(eve, far)).lists.map(({ id }) => id)).toEqual([few]);
});

it("turns down a search that makes no sense, and anyone signed out", async () => {
	const eve = await person("Eve");
	const good = "latitude=53&longitude=-2&km=5";
	for (const query of [
		"",
		"latitude=53&longitude=-2",
		"latitude=x&longitude=-2&km=5",
		"latitude=90&longitude=-2&km=5",
		"latitude=53&longitude=-2&km=500",
		"latitude=53&longitude=-2&km=0",
		`${good}&kind=${"x".repeat(51)}`,
	]) {
		expect(await eve.status("GET", `/public/lists?${query}`)).toBe(400);
	}
	for (const path of [`?${good}`, "/x", "/x/people/y/photo", "/x/people/y/visits/z/photos/p.jpg"]) {
		expect((await request("GET", `/public/lists${path}`)).status).toBe(401);
	}
});

it("never shows a visit again once it was taken out, whatever its author does", async () => {
	const { alex, eve, list, town } = await shared("public");
	// As `docs/safety.md` does it after a report, here to the list's own owner.
	await env.DB.prepare("UPDATE list_entries SET taken_out = 1 WHERE list_id = ? AND entry_id = 'a'")
		.bind(list)
		.run();
	await send(alex, { ...visit("a", list, town, { lists: [] }), changedAt: 2 });
	await send(alex, { ...visit("a", list, town), changedAt: 3 });
	expect((await look(eve, list)).entries).toEqual([]);
	expect((await browse(eve, town)).lists).toEqual([]);
});

it("shows nothing of a list that isn't public, and stops as soon as it's made private", async () => {
	const { alex, sam, eve, list, town } = await shared("people");
	const photo = `/public/lists/${list}/people/${alex.id}/visits/a/photos/a.jpg`;
	const face = `/public/lists/${list}/people/${alex.id}/photo`;
	await env.PHOTOS.put(`people/${alex.id}/visits/a/a.jpg`, "photo");
	await env.PHOTOS.put(`face-${alex.id}`, "face");
	await env.DB.prepare("UPDATE people SET photo = ? WHERE id = ?")
		.bind(`face-${alex.id}`, alex.id)
		.run();
	const expectAll = async (status: number) => {
		for (const path of [`/public/lists/${list}`, photo, face]) {
			expect(await eve.status("GET", path)).toBe(status);
		}
		expect((await browse(eve, town)).lists).toHaveLength(status === 200 ? 1 : 0);
	};
	await expectAll(404);
	expect(await change(sam, list, "public")).toBe(404);
	await expectAll(404);
	expect(await change(alex, list, "public")).toBe(204);
	await expectAll(200);
	// Looking doesn't let anyone in.
	expect((await eve.read()).lists).toEqual([]);
	expect(await eve.status("GET", `/lists/${list}/entries`)).toBe(404);
	const comment = `/lists/${list}/people/${alex.id}/entries/a/comments/c`;
	expect(await eve.status("PUT", comment, { words: "Hi" })).toBe(204);
	expect(await change(alex, list, "me")).toBe(204);
	await expectAll(404);
	expect(await eve.status("PUT", `${comment}2`, { words: "Hi" })).toBe(404);
});

it("hides everyone else in a public list until they agree, and asks again next time", async () => {
	const { alex, sam, eve, list, town } = await shared("people");
	const answer = (who: Person, shown: unknown) =>
		who.status("PUT", `/lists/${list}/shown`, { shown });
	const samsPhoto = `/public/lists/${list}/people/${sam.id}/visits/s/photos/s.jpg`;
	const samsFace = `/public/lists/${list}/people/${sam.id}/photo`;
	await env.PHOTOS.put(`people/${sam.id}/visits/s/s.jpg`, "photo");
	await env.PHOTOS.put(`face-${sam.id}`, "face");
	await env.DB.prepare("UPDATE people SET photo = ? WHERE id = ?")
		.bind(`face-${sam.id}`, sam.id)
		.run();
	const expectSam = async (isShown: boolean) => {
		const { people, entries } = await look(eve, list);
		const [found] = (await browse(eve, town)).lists;
		expect(people.map(({ name }) => name)).toEqual(isShown ? ["Alex", "Sam"] : ["Alex"]);
		expect(entries.map(({ id }) => id).toSorted()).toEqual(isShown ? ["a", "s"] : ["a"]);
		expect(found).toMatchObject({ places: isShown ? 2 : 1 });
		expect(JSON.stringify([people, entries, found]).includes(sam.id)).toBe(isShown);
		expect(await eve.status("GET", samsPhoto)).toBe(isShown ? 200 : 404);
		expect(await eve.status("GET", samsFace)).toBe(isShown ? 200 : 404);
	};
	// There is nothing to answer yet.
	expect(await answer(sam, true)).toBe(404);
	await change(alex, list, "public");
	expect((await sam.read()).lists).toMatchObject([{ audience: "public", shown: null }]);
	await expectSam(false);
	for (const [who, shown, status] of [
		[alex, true, 404],
		[eve, true, 404],
		[sam, "yes", 400],
	] as const) {
		expect(await answer(who, shown)).toBe(status);
	}
	await expectSam(false);
	expect(await answer(sam, true)).toBe(204);
	expect((await sam.read()).lists).toMatchObject([{ shown: true }]);
	await expectSam(true);
	expect(await answer(sam, false)).toBe(204);
	await expectSam(false);

	await answer(sam, true);
	// A new name asks nobody again.
	await change(alex, list, "public");
	await expectSam(true);
	await change(alex, list, "people");
	await change(alex, list, "public");
	expect((await sam.read()).lists).toMatchObject([{ shown: null }]);
	await expectSam(false);

	await answer(sam, true);
	await sam.status("DELETE", `/lists/${list}/people/${sam.id}`);
	await expectSam(false);
});

it("never shows prices, who was there, a private note, a hidden person's words or places to try", async () => {
	const { alex, sam, eve, list, town } = await shared("public");
	const place = { name: "Secret plan", kind: "Pub or bar", position: town };
	await send(alex, visit("b", list, town, { note: "Sit by the window", noteShared: true }), {
		id: "name:secret",
		kind: "want",
		changedAt: 1,
		body: { place, lists: [list] },
	});
	const path = `/lists/${list}/people/${alex.id}/entries/a`;
	expect(await sam.status("PUT", `${path}/comments/c1`, { words: "Between us" })).toBe(204);
	expect(await sam.status("PUT", `${path}/reactions/yum`)).toBe(204);
	const response = await eve.call("GET", `/public/lists/${list}`);
	const text = await response.clone().text();
	for (const secret of ["Jo", "1850", "Tell nobody", "Secret plan", "Between us", "yum", sam.id]) {
		expect(text).not.toContain(secret);
	}
	const { entries } = await response.json<Open>();
	expect(entries.map(({ body }) => body.note)).toEqual([undefined, "Sit by the window"]);
	expect((await browse(eve, town, "&kind=Pub%20or%20bar")).lists).toEqual([]);
	// Taken out by its owner, a visit is gone for everyone.
	expect(await alex.status("DELETE", `/lists/${list}/people/${alex.id}/entries/b`)).toBe(204);
	expect((await look(eve, list)).entries.map(({ id }) => id)).toEqual(["a"]);
});

it("tells people outside a list the month of a visit, and never the day or when it was added", async () => {
	const { alex, sam, eve, list } = await shared("public");
	await send(alex, visit("wrong", list, newTown(), { visitedOn: "20 December 2026" }));
	expect(await sam.status("PUT", `/lists/${list}/people/${alex.id}/entries/a/reactions/yum`)).toBe(
		204,
	);
	expect(await eve.status("PUT", `/lists/${list}/people/${alex.id}/entries/a/reactions/fire`)).toBe(
		204,
	);
	type Told = {
		entries: Array<{
			id: string;
			addedAt: number;
			body: { visitedOn?: string };
			reactions: Array<{ at: number }>;
		}>;
	};
	const visitIn = async (who: Person, path: string) => {
		const { entries } = await (await who.call("GET", path)).json<Told>();
		return entries.find(({ id }) => id === "a");
	};
	const seen = await visitIn(eve, `/public/lists/${list}`);
	expect(seen).toMatchObject({ addedAt: 0, body: { visitedOn: "2026-12-01" } });
	expect(seen?.reactions.map(({ at }) => at)).toEqual([0]);
	expect(await (await eve.call("GET", `/public/lists/${list}`)).text()).not.toMatch(
		/2026-12-20|20 December/,
	);
	// The people in the list still see it all, and so does someone who joins, until they leave.
	const inside = `/lists/${list}/entries`;
	expect(await visitIn(sam, inside)).toMatchObject({
		addedAt: expect.any(Number),
		body: { visitedOn: "2026-12-20" },
	});
	expect((await visitIn(sam, inside))?.addedAt).toBeGreaterThan(0);
	expect(await eve.status("GET", inside)).toBe(404);
	await join(eve, await alex.link(list));
	expect(await visitIn(eve, inside)).toMatchObject({ body: { visitedOn: "2026-12-20" } });
	expect(await eve.status("DELETE", `/lists/${list}/people/${eve.id}`)).toBe(204);
	expect(await eve.status("GET", inside)).toBe(404);
	expect(await visitIn(eve, `/public/lists/${list}`)).toMatchObject({
		body: { visitedOn: "2026-12-01" },
	});
});

it("doesn't give away by the order of lists or photos which was added first in a month", async () => {
	const [alex, sam, eve, town] = [
		await person("Alex"),
		await person("Sam"),
		await person("Eve"),
		newTown(),
	];
	const lists = [await alex.make("A", "public"), await sam.make("S", "public")].toSorted();
	const [first, second] = lists;
	const ownerOf = async (list: string) =>
		(await alex.read()).lists.some(({ id }) => id === list) ? alex : sam;
	await send(await ownerOf(first), visit("m1", first, town), visit("m2", first, town));
	await send(await ownerOf(second), visit("n1", second, town), visit("n2", second, town));
	const addedOn = (id: string, day: string) =>
		env.DB.prepare(
			"UPDATE list_entries SET added_at = unixepoch(?) WHERE entry_id = ? AND list_id IN (?, ?)",
		)
			.bind(day, id, first, second)
			.run();
	await addedOn("m1", "2026-12-02");
	await addedOn("m2", "2026-12-09");
	await addedOn("n1", "2026-12-20");
	await addedOn("n2", "2026-12-21");
	const sameMonth = (await browse(eve, town)).lists;
	expect(sameMonth.map(({ id }) => id)).toEqual(lists);
	expect(sameMonth[0]?.photos.map(({ id }) => id)).toEqual(["m1", "m2"]);
	await addedOn("m2", "2027-01-01");
	await addedOn("n2", "2027-02-01");
	const later = (await browse(eve, town)).lists;
	expect(later.map(({ id }) => id)).toEqual([second, first]);
	expect(later[1]?.photos.map(({ id }) => id)).toEqual(["m2", "m1"]);
});

it("says that a list is public before someone joins", async () => {
	const [alex, sam] = [await person("Alex"), await person("Sam")];
	const first = await alex.make("First");
	await join(sam, await alex.link(first));
	const list = await alex.make("Open", "public");
	const code = await alex.link(list);
	expect(await (await request("GET", `/invitations/${code}`)).json()).toMatchObject({
		audience: "public",
	});
	expect(await alex.status("PUT", `/lists/${list}/people/${sam.id}`)).toBe(204);
	expect((await sam.read()).invitations).toMatchObject([{ id: list, audience: "public" }]);
});

it("shows someone's public lists only where they agreed to be shown", async () => {
	const { alex, sam, eve, list, town } = await shared("public");
	const secret = await sam.make("Secret", "people");
	await send(sam, visit("hidden", secret, town));
	await env.DB.prepare(
		"UPDATE people SET created_at = unixepoch('2026-11-30 23:59:59') WHERE id = ?",
	)
		.bind(alex.id)
		.run();
	const found = await profile(eve, alex);
	expect(await found.json()).toMatchObject({
		joinedIn: "2026-11",
		id: alex.id,
		name: "Alex",
		more: false,
		lists: [{ id: list, name: "Us", places: 1, photos: [{ personId: alex.id, id: "a" }] }],
	});

	// Sam hasn't agreed, so to a stranger there is nobody there. Nor is there for a friend.
	expect((await profile(eve, sam)).status).toBe(404);
	expect((await profile(alex, sam)).status).toBe(404);
	expect((await profile(eve, eve)).status).toBe(404);
	expect((await request("GET", `/public/people/${alex.id}`)).status).toBe(401);

	expect(await sam.status("PUT", `/lists/${list}/shown`, { shown: true })).toBe(204);
	const theirs = await (await profile(eve, sam)).json<Found>();
	expect(theirs.lists).toMatchObject([{ id: list, owner: "Alex", places: 2 }]);
	// Their own photos come first.
	expect(theirs.lists[0]?.photos.map(({ personId }) => personId)).toEqual([sam.id, alex.id]);

	await change(alex, list, "people");
	expect((await profile(eve, alex)).status).toBe(404);
	expect((await profile(eve, sam)).status).toBe(404);
});

const inside = async (who: Person, list: string) =>
	(await who.call("GET", `/lists/${list}/entries`)).json<Open>();
const wordsIn = ({ entries }: Open) =>
	entries.flatMap(({ comments }) => comments.map((one) => one.words));

it("lets anyone comment and react in a public list, but not add to it", async () => {
	const { alex, sam, eve, list, town } = await shared("public");
	const about = (who: Person, id: string) => `/lists/${list}/people/${who.id}/entries/${id}`;
	await env.PHOTOS.put(`face-${eve.id}`, "face");
	await env.DB.prepare("UPDATE people SET photo = ? WHERE id = ?")
		.bind(`face-${eve.id}`, eve.id)
		.run();
	const kim = await person("Kim");
	const face = `/public/lists/${list}/people/${eve.id}/photo`;
	expect(await kim.status("GET", face)).toBe(404);
	// As if Alex last looked a while ago, because the server counts in whole seconds.
	await env.DB.prepare("UPDATE list_people SET seen_at = 1 WHERE list_id = ? AND person_id = ?")
		.bind(list, alex.id)
		.run();
	const before = (await alex.read()).lists[0]?.news ?? 0;
	const said = `${about(alex, "a")}/comments/eve-${list}`;
	expect(await eve.status("PUT", said, { words: "Try the bun" })).toBe(204);
	expect(await eve.status("PUT", said, { words: "Try the bun" })).toBe(204);
	expect(await eve.status("PUT", `${about(alex, "a")}/reactions/yum`)).toBe(204);
	// Sam hasn't agreed to be shown, so nobody outside the list can say anything about his visit.
	expect(await eve.status("PUT", `${about(sam, "s")}/comments/x-${list}`, { words: "Hi" })).toBe(
		404,
	);
	expect(await eve.status("PUT", `${about(sam, "s")}/reactions/yum`)).toBe(404);

	for (const seen of [await look(kim, list), await inside(alex, list)]) {
		const entry = seen.entries.find(({ id }) => id === "a");
		expect(entry?.comments).toMatchObject([{ personId: eve.id, words: "Try the bun" }]);
		expect(entry?.reactions).toMatchObject([{ personId: eve.id, reaction: "yum" }]);
		expect(seen.guests).toMatchObject([{ id: eve.id, name: "Eve", photo: expect.any(String) }]);
		expect(seen.people?.some(({ id }) => id === eve.id) ?? false).toBe(false);
	}
	expect(await kim.status("GET", face)).toBe(200);
	expect((await alex.read()).lists[0]?.news).toBe(before + 2);

	await send(eve, visit("e", list, town));
	expect((await look(kim, list)).entries.map(({ id }) => id)).toEqual(["a"]);
	expect((await inside(alex, list)).entries).toHaveLength(2);

	// Someone else can't delete it. Whoever wrote it can, and so can the list's owner.
	const comment = `/lists/${list}/comments/eve-${list}`;
	expect(await kim.status("DELETE", comment)).toBe(404);
	expect(await eve.status("DELETE", comment)).toBe(204);
	expect(await eve.status("PUT", said, { words: "Again" })).toBe(204);
	expect(await alex.status("DELETE", comment)).toBe(204);
	expect(await eve.status("DELETE", `${about(alex, "a")}/reactions/yum`)).toBe(204);
	expect(await look(kim, list)).toMatchObject({ guests: [] });
	expect(await kim.status("GET", face)).toBe(404);
});

it("keeps what was said in private, or by someone hidden, between the people in the list", async () => {
	const { alex, sam, eve, list } = await shared("people");
	const say = (who: Person, words: string) =>
		who.status("PUT", `/lists/${list}/people/${alex.id}/entries/a/comments/${words}-${list}`, {
			words,
		});
	await say(alex, "before");
	await say(sam, "sam-before");
	await change(alex, list, "public");
	await say(alex, "after");
	await say(sam, "sam-after");
	await say(eve, "eve");
	const all = ["before", "sam-before", "after", "sam-after", "eve"];
	expect(wordsIn(await look(eve, list))).toEqual(["after", "eve"]);
	expect(wordsIn(await look(sam, list))).toEqual(["after", "sam-after", "eve"]);
	expect(JSON.stringify(await look(eve, list))).not.toContain(sam.id);
	expect(wordsIn(await inside(sam, list))).toEqual(all);
	await sam.status("PUT", `/lists/${list}/shown`, { shown: true });
	expect(wordsIn(await look(eve, list))).toEqual(["after", "sam-after", "eve"]);

	await change(alex, list, "people");
	expect(await eve.status("GET", `/public/lists/${list}`)).toBe(404);
	const kept = await inside(sam, list);
	expect(wordsIn(kept)).toEqual(all.filter((words) => words !== "eve"));
	expect(kept.guests).toEqual([]);
	// They can still take back what they said.
	expect(await eve.status("DELETE", `/lists/${list}/comments/eve-${list}`)).toBe(204);
});

it("hides what guests said while a list isn't public, wherever it counts, and brings it back", async () => {
	const { alex, sam, eve, list } = await shared("public");
	const path = `/lists/${list}/people/${alex.id}/entries/a`;
	const say = (who: Person, id: string) =>
		who.status("PUT", `${path}/comments/${id}-${list}`, { words: id });
	expect(await say(sam, "sam")).toBe(204);
	expect(await say(eve, "eve")).toBe(204);
	expect(await eve.status("PUT", `${path}/reactions/yum`)).toBe(204);
	// As if Alex last looked a while ago, because the server counts in whole seconds.
	await env.DB.prepare("UPDATE list_people SET seen_at = 1 WHERE list_id = ? AND person_id = ?")
		.bind(list, alex.id)
		.run();
	const seen = async () => {
		const open = await inside(alex, list);
		return {
			words: wordsIn(open),
			reactions: open.entries.flatMap(({ reactions }) => reactions).length,
			guests: open.guests.map(({ name }) => name),
			news: (await alex.read()).lists[0]?.news,
		};
	};
	// The third piece of news is Sam's visit.
	const shown = { words: ["sam", "eve"], reactions: 1, guests: ["Eve"], news: 4 };
	const hidden = { words: ["sam"], reactions: 0, guests: [], news: 2 };
	expect(await seen()).toEqual(shown);
	await change(alex, list, "people");
	expect(await seen()).toEqual(hidden);

	// What nobody sees doesn't take up the room of those in the list.
	await env.DB.batch(
		Array.from({ length: 149 }, (_, n) =>
			env.DB.prepare(
				`INSERT INTO list_comments (list_id, person_id, entry_id, author_id, public, id, words)
				VALUES (?1, ?2, 'a', ?3, 1, ?4, 'Hi')`,
			).bind(list, alex.id, eve.id, `${n}-${list}`),
		),
	);
	for (let n = 0; n < 51; n += 1) {
		expect(await say(sam, `more${n}`)).toBe(204);
	}
	await env.DB.prepare(
		"DELETE FROM list_comments WHERE list_id = ? AND (words = 'Hi' OR words LIKE 'more%')",
	)
		.bind(list)
		.run();

	await change(alex, list, "me");
	expect(await seen()).toMatchObject({ words: ["sam"], reactions: 0, guests: [] });
	await change(alex, list, "public");
	expect(await seen()).toEqual(shown);
	// Someone who joins is no longer a guest, so theirs stay.
	expect(await join(eve, await alex.link(list))).toBe(200);
	await change(alex, list, "people");
	expect(await seen()).toEqual({ ...shown, guests: [] });
});

it("lets one outsider say only so much about a visit", async () => {
	const { alex, sam, eve, list } = await shared("public");
	const say = (who: Person, n: number) =>
		who.status("PUT", `/lists/${list}/people/${alex.id}/entries/a/comments/${n}-${list}`, {
			words: "Hi",
		});
	for (let n = 0; n < 20; n += 1) {
		expect(await say(eve, n)).toBe(204);
	}
	expect(await say(eve, 20)).toBe(409);
	expect(await say(sam, 21)).toBe(204);
});

const accept = (who: Person, code: string, shown?: unknown) =>
	who.status("POST", `/invitations/${code}/join`, { shown });

it("shows whoever joins a public list at once, if their app told them so", async () => {
	const [alex, sam] = [await person("Alex"), await person("Sam")];
	const [kim, eve] = [await person("Kim"), await person("Eve")];
	const [first, list] = [await alex.make("First"), await alex.make("Open", "public")];
	await join(kim, await alex.link(first));
	const town = newTown();
	const names = async () => (await look(eve, list)).people.map(({ name }) => name).toSorted();

	expect(await accept(sam, await alex.link(list), true)).toBe(200);
	await send(sam, visit("s", list, town));
	expect(await names()).toEqual(["Alex", "Sam"]);
	expect((await look(eve, list)).entries.map(({ id }) => id)).toEqual(["s"]);

	await alex.status("PUT", `/lists/${list}/people/${kim.id}`);
	expect(await kim.status("POST", `/lists/${list}/join`, { shown: true })).toBe(204);
	expect(await names()).toEqual(["Alex", "Kim", "Sam"]);
	// Saying yes twice doesn't undo a change of mind.
	await kim.status("PUT", `/lists/${list}/shown`, { shown: false });
	await kim.status("POST", `/lists/${list}/join`, { shown: true });
	expect(await names()).toEqual(["Alex", "Sam"]);

	// An older app promised to ask first, and a list that isn't public has nothing to agree to.
	expect(await join(eve, await alex.link(list))).toBe(200);
	expect(await accept(sam, await alex.link(first), true)).toBe(200);
	expect((await eve.read()).lists).toMatchObject([{ shown: null }]);
	const sams = (await sam.read()).lists;
	expect(sams.find(({ id }) => id === first)).toMatchObject({ shown: null });
	expect(sams.find(({ id }) => id === list)).toMatchObject({ shown: true });
});

it("suggests what two others had at a place, most people first, without saying who", async () => {
	const { alex, sam, eve, list, town } = await shared("public");
	const other = await alex.make("Again", "public");
	const kim = await person("Kim");
	const kims = await kim.make("Kim's", "public");
	const place = { overtureId: crypto.randomUUID() };
	const had = async (who: Person) => {
		const response = await who.call("GET", `/public/dishes?place=${place.overtureId}`);
		expect(response.status).toBe(200);
		return (await response.json<{ dishes: Array<unknown> }>()).dishes;
	};
	const long = "x".repeat(101);
	await send(
		alex,
		// In two lists and on two visits, it is still one person.
		visit("one", list, town, { lists: [list, other], dishes: ["Miso ramen", "Shit pie"] }, place),
		visit("two", list, town, { dishes: ["miso ramen", "Gyoza", long, 7] }, place),
		visit("elsewhere", list, town, { dishes: ["Toast"] }),
	);
	expect(await had(eve)).toEqual([]);
	await send(
		sam,
		visit(
			"three",
			list,
			town,
			{ dishes: ["Miso ramen ", "Tea", "Gyoza", long, "Shit pie"] },
			place,
		),
	);
	// Sam hasn't agreed to be shown.
	expect(await had(eve)).toEqual([]);
	await sam.status("PUT", `/lists/${list}/shown`, { shown: true });
	const [gyoza, ramen] = [
		{ name: "Gyoza", people: 2 },
		{ name: "Miso ramen", people: 2 },
	];
	expect(await had(eve)).toEqual([gyoza, ramen]);
	// The phone knows its own, so it takes two others.
	expect(await had(alex)).toEqual([]);
	await send(kim, visit("four", kims, town, { dishes: ["Miso ramen", "Scone"] }, place));
	expect(await had(eve)).toEqual([{ ...ramen, people: 3 }, gyoza]);
	expect(await had(alex)).toEqual([ramen]);
	await eve.status("PUT", `/blocks/${sam.id}`);
	expect(await had(eve)).toEqual([ramen]);
	await change(alex, list, "people");
	await change(alex, other, "me");
	expect(await had(eve)).toEqual([]);

	expect(await eve.status("GET", "/public/dishes")).toBe(400);
	expect(await eve.status("GET", `/public/dishes?place=${"x".repeat(101)}`)).toBe(400);
	expect((await request("GET", "/public/dishes?place=x")).status).toBe(401);
});

it("takes the town and the place in a body too, where no record of addresses keeps them", async () => {
	const { alex, eve, list, town } = await shared("public");
	const place = { overtureId: crypto.randomUUID() };
	await send(alex, visit("one", list, town, { dishes: ["Gyoza"] }, { ...place, kind: "Bakery" }));
	const near = { ...town, km: 5 };
	const inAddress = await browse(eve, town);
	const inBody = await eve.call("POST", "/public/lists/search", near);
	expect(inAddress.lists).toHaveLength(1);
	expect(await inBody.json()).toEqual(inAddress);
	expect(
		await (await eve.call("POST", "/public/lists/search", { ...near, kind: "Zoo" })).json(),
	).toEqual({ lists: [], more: false });
	const kim = await person("Kim");
	const kims = await kim.make("Kim's", "public");
	await send(kim, visit("two", kims, town, { dishes: ["Gyoza"] }, place));
	expect(
		await (await eve.call("POST", "/public/dishes", { place: place.overtureId })).json(),
	).toEqual({ dishes: [{ name: "Gyoza", people: 2 }] });

	for (const body of [
		undefined,
		null,
		[],
		"x",
		{},
		{ ...near, km: 500 },
		{ ...near, latitude: {} },
	]) {
		expect(await eve.status("POST", "/public/lists/search", body)).toBe(400);
	}
	expect(await eve.status("POST", "/public/dishes", {})).toBe(400);
	expect((await request("POST", "/public/lists/search", undefined, near)).status).toBe(401);

	// Someone suspended may still look, as they can with the address.
	await env.DB.prepare("INSERT INTO suspensions (person_id, for_good) VALUES (?, 0)")
		.bind(eve.id)
		.run();
	expect(await eve.status("POST", "/public/lists/search", near)).toBe(200);
	expect(await eve.status("POST", "/public/dishes", { place: "x" })).toBe(200);
});

it("never reads everyone's visits or lists to answer one person", async () => {
	const alex = await person("Alex");
	const prepare = vi.spyOn(env.DB, "prepare");
	for (const path of [
		"/lists",
		"/public/lists?latitude=53&longitude=-2&km=5",
		"/public/dishes?place=x",
	]) {
		expect(await alex.status("GET", path)).toBe(200);
	}
	const asked = prepare.mock.calls.map(([sql]) => sql);
	prepare.mockRestore();
	const plans = await Promise.all(
		asked.map((sql) => {
			const values = new Set(sql.match(/\?\d+/g) ?? ["?"]);
			return env.DB.prepare(`EXPLAIN QUERY PLAN ${sql}`)
				.bind(...Array.from(values, () => "x"))
				.all<{ detail: string }>();
		}),
	);
	const steps = plans.flatMap(({ results }) => results.map(({ detail }) => detail));
	expect(steps.filter((step) => step.includes("diary_by_"))).toHaveLength(2);
	const whole = /^SCAN (?:lists|diary|entry|who|talk|inside|people|list_\w+)\b/;
	expect(steps.filter((step) => whole.test(step))).toEqual([]);
});

it("keeps room for the people in the list when others fill it with comments", async () => {
	const { alex, sam, eve, list } = await shared("public");
	const add = (from: number, count: number) =>
		env.DB.batch(
			Array.from({ length: count }, (_, n) =>
				env.DB.prepare(
					`INSERT INTO list_comments (list_id, person_id, entry_id, author_id, public, id, words)
					VALUES (?1, ?2, 'a', ?2, 1, ?3, 'Hi')`,
				).bind(list, alex.id, `${from + n}-${list}`),
			),
		);
	const say = (who: Person) =>
		who.status(
			"PUT",
			`/lists/${list}/people/${alex.id}/entries/a/comments/${crypto.randomUUID()}`,
			{
				words: "Hi",
			},
		);
	await add(0, 149);
	expect(await say(eve)).toBe(204);
	expect(await say(eve)).toBe(409);
	expect(await say(sam)).toBe(204);
	await add(200, 49);
	expect(await say(sam)).toBe(409);
});

it("puts places that several people went to before many places", async () => {
	const [alex, sam, eve] = [await person("Alex"), await person("Sam"), await person("Eve")];
	const town = newTown();
	const [big, real, secret] = [
		await alex.make("Big", "public"),
		await sam.make("Real", "public"),
		await sam.make("Secret", "people"),
	];
	const order = async () => (await browse(eve, town)).lists.map(({ id }) => id);
	await send(alex, ...[1, 2, 3, 4].map((n) => visit(`big${n}`, big, town)));
	await send(sam, visit("m1", real, town), visit("m2", real, town, {}, { overtureId: "m1" }));
	expect(await order()).toEqual([big, real]);

	// A visit that isn't in a public list changes nothing, even to the same place.
	await send(sam, visit("hush", secret, town, {}, { overtureId: "big1" }));
	const third = await eve.make("Third", "public");
	await send(eve, visit("t", third, town, {}, { overtureId: "m1" }));
	// Both went to that one. Nobody else is known to have been to any of Alex's four.
	expect((await order()).toSorted()).toEqual([big, real, third].toSorted());
	expect((await order()).at(-1)).toBe(big);
	// The same person twice isn't two people.
	const copy = await alex.make("Copy", "public");
	await send(alex, visit("copy", copy, town, {}, { overtureId: "big1" }));
	expect((await order()).slice(2)).toEqual([big, copy]);
});

it("counts each person outside a list once for their reactions, and nobody in it", async () => {
	const [alex, sam, eve] = [await person("Alex"), await person("Sam"), await person("Eve")];
	const [kim, joe] = [await person("Kim"), await person("Joe")];
	const town = newTown();
	const [mine, other] = [await alex.make("Mine", "public"), await sam.make("Other", "public")];
	await join(joe, await alex.link(mine));
	await send(alex, visit("m", mine, town));
	await send(sam, visit("o1", other, town), visit("o2", other, town), visit("o3", other, town));
	const order = async (who = eve) => (await browse(who, town)).lists.map(({ id }) => id);
	const react = async (who: Person, ...given: Array<string>) => {
		for (const one of given) {
			const path = `/lists/${mine}/people/${alex.id}/entries/m/reactions/${one}`;
			expect(await who.status("PUT", path)).toBe(204);
		}
	};
	await react(alex, "yum", "fire", "eyes");
	await react(joe, "yum", "fire", "eyes");
	expect(await order()).toEqual([other, mine]);
	await react(kim, "yum");
	expect(await order()).toEqual([mine, other]);
	// Kim's four are still one person, and so is Eve, for the list with more places.
	await react(kim, "fire", "laugh", "eyes");
	const path = `/lists/${other}/people/${sam.id}/entries/o1/reactions/yum`;
	expect(await eve.status("PUT", path)).toBe(204);
	expect(await order()).toEqual([other, mine]);
	// Kim no longer sees anything of Eve's, nor what it did.
	expect(await kim.status("PUT", `/blocks/${eve.id}`)).toBe(204);
	expect(await order(kim)).toEqual([mine, other]);
	// Someone who joins the list no longer counts for it.
	expect(await join(kim, await alex.link(mine))).toBe(200);
	expect(await order(kim)).toEqual([other, mine]);
});

it("shows at most three lists of one person in a town, those with the most places", async () => {
	const [alex, sam, eve] = [await person("Alex"), await person("Sam"), await person("Eve")];
	const town = newTown();
	const best = await alex.make("Best", "public");
	await send(alex, visit("b1", best, town), visit("b2", best, town));
	for (const n of [1, 2, 3]) {
		await send(alex, visit(`more${n}`, await alex.make("More", "public"), town));
	}
	const other = await sam.make("Sam's", "public");
	await send(sam, visit("s", other, town));
	const { lists } = await browse(eve, town);
	expect(lists).toHaveLength(4);
	expect(lists[0]?.id).toBe(best);
	expect(lists.map(({ id }) => id)).toContain(other);
	// Their own page still shows them all.
	expect((await (await profile(eve, alex)).json<Found>()).lists).toHaveLength(4);
});
