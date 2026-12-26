import { env } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import { join, person, request } from "./people.ts";
import type { Person } from "./people.ts";

type Entries = {
	entries: Array<{
		personId: string;
		comments: Array<{ words: string }>;
		reactions: Array<object>;
	}>;
};
type Found = { lists: Array<{ id: string }> };
const position = { latitude: 30, longitude: 20 };

const suspend = ({ id }: Person, forGood = 0) =>
	env.DB.prepare("INSERT INTO suspensions (person_id, for_good) VALUES (?, ?)")
		.bind(id, forGood)
		.run();
const lift = ({ id }: Person) =>
	env.DB.prepare("DELETE FROM suspensions WHERE person_id = ?").bind(id).run();
const send = async (who: Person, id: string, lists: Array<string>, changedAt = 1, more = {}) =>
	expect(
		await who.status("POST", "/diary/changes", {
			changes: [
				{
					id,
					kind: "visit",
					changedAt,
					body: { place: { name: id, position }, photos: ["p.jpg"], lists, ...more },
				},
			],
		}),
	).toBe(204);
const authors = async (who: Person, path: string) => {
	const response = await who.call("GET", path);
	if (response.status !== 200) {
		return response.status;
	}
	const { entries } = await response.json<Entries>();
	return entries.map(({ personId }) => personId);
};
const listsOf = async (who: Person) => (await who.read()).lists.map(({ id }) => id);

/** Bad and Kim are in a list of each other's, both public, with a visit from each in both. */
async function together() {
	const [bad, kim, eve] = [await person("Bad"), await person("Kim"), await person("Eve")];
	const [his, hers] = [await bad.make("His", "public"), await kim.make("Hers", "public")];
	await join(kim, await bad.link(his));
	await join(bad, await kim.link(hers));
	await send(bad, "b", [his, hers]);
	await send(kim, "k", [his, hers]);
	for (const [who, list] of [
		[kim, his],
		[bad, hers],
	] as const) {
		expect(await who.status("PUT", `/lists/${list}/shown`, { shown: true })).toBe(204);
	}
	const talk = `/lists/${hers}/people/${kim.id}/entries/k`;
	expect(await bad.status("PUT", `${talk}/comments/c-${bad.id}`, { words: "Nasty" })).toBe(204);
	expect(await bad.status("PUT", `${talk}/reactions/yum`)).toBe(204);
	return { bad, kim, eve, his, hers, talk };
}

it("hides everything someone suspended shared from everyone else, and brings it back", async () => {
	const { bad, kim, eve, his, hers } = await together();
	const look = async () => ({
		lists: (await listsOf(kim)).length,
		his: await authors(kim, `/lists/${his}/entries`),
		hers: await authors(kim, `/lists/${hers}/entries`),
		publicHis: await authors(eve, `/public/lists/${his}`),
		publicHers: await authors(eve, `/public/lists/${hers}`),
		profile: await eve.status("GET", `/public/people/${bad.id}`),
		people: (await kim.read()).lists.find(({ id }) => id === hers)?.people.length,
	});
	const before = await look();
	const both = [bad.id, kim.id].toSorted();
	expect(before).toEqual({
		lists: 2,
		his: both,
		hers: both,
		publicHis: both,
		publicHers: both,
		profile: 200,
		people: 2,
	});
	await suspend(bad);
	expect(await look()).toEqual({
		lists: 1,
		his: 404,
		hers: [kim.id],
		publicHis: 404,
		publicHers: [kim.id],
		profile: 404,
		people: 1,
	});
	for (const path of [`/lists/${hers}/entries`, `/public/lists/${hers}`]) {
		const text = await (await kim.call("GET", path)).text();
		expect(text).not.toContain("Nasty");
		expect(text).not.toContain(bad.id);
	}
	const near = "/public/lists?latitude=30&longitude=20&km=5";
	const found = await (await eve.call("GET", near)).json<Found>();
	expect(found.lists.map(({ id }) => id)).toEqual([hers]);
	await lift(bad);
	expect(await look()).toEqual(before);
});

it("lets nobody in through an invitation from someone suspended", async () => {
	const [bad, kim, eve] = [await person("Bad"), await person("Kim"), await person("Eve")];
	const [first, second] = [await bad.make("First"), await bad.make("Second")];
	await join(kim, await bad.link(first));
	expect(await bad.status("PUT", `/lists/${second}/people/${kim.id}`)).toBe(204);
	const code = await bad.link(second);
	await suspend(bad);
	expect((await kim.read()).invitations).toEqual([]);
	expect((await request("GET", `/invitations/${code}`)).status).toBe(404);
	expect(await join(eve, code)).toBe(404);
	await lift(bad);
	expect((await kim.read()).invitations).toHaveLength(1);
	expect(await join(eve, code)).toBe(200);
});

it("turns down everything someone suspended could do to others", async () => {
	const { bad, kim, his, hers, talk } = await together();
	const code = await kim.link(await kim.make("Other"));
	await suspend(bad);
	for (const [method, path, body] of [
		["PUT", `${talk}/comments/new`, { words: "Hi" }],
		["PUT", `${talk}/reactions/fire`],
		["DELETE", `${talk}/reactions/yum`],
		["DELETE", `/lists/${hers}/comments/c-${bad.id}`],
		["PUT", `/lists/${crypto.randomUUID()}`, { name: "New", audience: "public" }],
		["PUT", `/lists/${his}`, { name: "Worse", audience: "public" }],
		["DELETE", `/lists/${his}`],
		["POST", `/lists/${his}/links`],
		["DELETE", `/lists/${his}/people/${kim.id}`],
		["DELETE", `/lists/${his}/people/${kim.id}/entries/k`],
		["PUT", `/lists/${hers}/shown`, { shown: true }],
		["POST", `/invitations/${code}/join`],
		["POST", "/invitations/join", { code }],
		["PUT", `/blocks/${kim.id}`],
		["PUT", "/reports/r", { reason: "spam", personId: kim.id }],
		["PATCH", "/me", { name: "Worse" }],
		["DELETE", "/me/photo"],
	] as const) {
		const response = await bad.call(method, path, body);
		expect([path, response.status, await response.json()]).toEqual([
			path,
			403,
			{ error: "suspended" },
		]);
	}
});

it("leaves someone suspended their diary, and shows them nothing of anyone else's", async () => {
	const { bad, kim, his, hers } = await together();
	await suspend(bad);
	expect(await (await bad.call("GET", "/me")).json()).toMatchObject({ suspended: "suspended" });
	await send(bad, "private", []);
	await send(bad, "b", [his, hers], 2, { note: "Later" });
	const photo = "/diary/visits/private/photos/p.jpg";
	expect(await bad.status("PUT", photo, new Uint8Array([0xff, 0xd8, 0xff, 0xff, 0xd9]))).toBe(204);
	expect(await bad.status("GET", photo)).toBe(200);
	const { changes } = await (
		await bad.call("GET", "/diary/changes?since=0")
	).json<{ changes: Array<{ id: string; body: object }> }>();
	expect(changes.map(({ id }) => id).toSorted()).toEqual(["b", "private"]);
	expect(changes.find(({ id }) => id === "b")?.body).toMatchObject({ note: "Later" });

	// Their own list stays, with only what is theirs in it.
	expect(await listsOf(bad)).toEqual([his]);
	expect(await authors(bad, `/lists/${his}/entries`)).toEqual([bad.id]);
	expect(await authors(bad, `/lists/${hers}/entries`)).toBe(404);
	expect(await authors(bad, `/public/lists/${hers}`)).toBe(404);
	expect(await bad.status("GET", `/people/${kim.id}/photo`)).toBe(404);

	expect(await bad.status("POST", "/me/delete", {})).toBe(204);
	expect(await bad.status("GET", "/me")).toBe(401);
	const left = env.DB.prepare("SELECT count(*) AS n FROM suspensions WHERE person_id = ?");
	expect(await left.bind(bad.id).first("n")).toBe(0);
});

it("says when it is for good, and nothing to everyone else", async () => {
	const [bad, kim] = [await person("Bad"), await person("Kim")];
	await suspend(bad, 1);
	expect(await (await bad.call("GET", "/me")).json()).toMatchObject({ suspended: "banned" });
	expect(await (await kim.call("GET", "/me")).json()).toMatchObject({ suspended: null });
	expect(await bad.status("POST", "/sign-out")).toBe(204);
});
