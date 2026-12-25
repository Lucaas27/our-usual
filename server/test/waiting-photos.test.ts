import { env } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import { join, person } from "./people.ts";
import type { Person } from "./people.ts";

type Wait = { why: string; until?: number } | null;
type Open = {
	people: Array<{ id: string; photo: string | null }>;
	guests: Array<{ id: string; photo: string | null }>;
	entries: Array<{ personId: string; body: { photos: Array<string> }; photosWait?: Wait }>;
};
const position = { latitude: 40, longitude: 10 };

/** Ada's list with Ben in it, and a visit of hers with a photo. Both have a photo of themselves. */
async function shared(audience: string, isNew = false) {
	const [ada, ben, eve] = [
		await person("Ada", { isNew }),
		await person("Ben"),
		await person("Eve"),
	];
	const list = await ada.make("Us", audience);
	expect(await join(ben, await ada.link(list))).toBe(200);
	const visit = `v-${ada.id}`;
	const body = { place: { name: "Place", position }, photos: ["p.jpg"], lists: [list] };
	const changes = [{ id: visit, kind: "visit", changedAt: 1, body }];
	expect(await ada.status("POST", "/diary/changes", { changes })).toBe(204);
	await env.PHOTOS.put(`people/${ada.id}/visits/${visit}/p.jpg`, "photo");
	await giveFace(ada);
	return { ada, ben, eve, list, visit };
}
type Shared = Awaited<ReturnType<typeof shared>>;
async function giveFace({ id }: Person) {
	await env.PHOTOS.put(`face-${id}`, "face");
	await env.DB.prepare("UPDATE people SET photo = ?1 WHERE id = ?2").bind(`face-${id}`, id).run();
}

/** What someone can see of Ada's photos through the addresses for people outside the list. */
async function outside(who: Person, { ada, list, visit }: Shared) {
	const open = `/public/lists/${list}`;
	const { people, entries } = await (await who.call("GET", open)).json<Open>();
	const [near, profile] = await Promise.all(
		["/public/lists?latitude=40&longitude=10&km=5", `/public/people/${ada.id}`].map(async (path) =>
			(await who.call("GET", path)).json<{
				photo: string | null;
				lists: Array<{ id: string; photos: Array<unknown> }>;
			}>(),
		),
	);
	const covers = [near, profile].map(
		(found) => found?.lists.find(({ id }) => id === list)?.photos.length,
	);
	return {
		photos: [
			entries.find(({ personId }) => personId === ada.id)?.body.photos.length,
			...covers,
			await who.status("GET", `${open}/people/${ada.id}/visits/${visit}/photos/p.jpg`),
		],
		face: [
			typeof people.find(({ id }) => id === ada.id)?.photo,
			typeof profile?.photo,
			await who.status("GET", `${open}/people/${ada.id}/photo`),
		],
	};
}
const seen = { photos: [1, 1, 1, 200], face: ["string", "string", 200] };
const hidden = { photos: [0, 0, 0, 404], face: ["object", "object", 404] };

/** The same for someone in the list, where nothing ever waits. */
async function inside(who: Person, { ada, list, visit }: Shared) {
	const { entries } = await (await who.call("GET", `/lists/${list}/entries`)).json<Open>();
	return [
		entries.find(({ personId }) => personId === ada.id)?.body.photos.length,
		await who.status("GET", `/lists/${list}/people/${ada.id}/visits/${visit}/photos/p.jpg`),
		await who.status("GET", `/people/${ada.id}/photo`),
	];
}
const all = [1, 200, 200];
const whyFor = async (who: Person, path: string) => {
	const { entries } = await (await who.call("GET", path)).json<Open>();
	return entries.map(({ photosWait = null }) => photosWait);
};
const report = async (who: Person, what: object) =>
	expect(
		await who.status("PUT", `/reports/${crypto.randomUUID()}`, { reason: "other", ...what }),
	).toBe(204);

it("keeps a new account's photos out of public lists for three days, and tells only its owner", async () => {
	const shown = await shared("public", true);
	const { ada, ben, eve, list } = shown;
	expect(await outside(eve, shown)).toEqual(hidden);
	expect(await outside(ada, shown)).toEqual(seen);
	expect(await inside(ben, shown)).toEqual(all);
	const made = await env.DB.prepare("SELECT created_at AS at FROM people WHERE id = ?")
		.bind(ada.id)
		.first<number>("at");
	const wait = { why: "new", until: (made ?? 0) + 3 * 86_400 };
	for (const path of [`/lists/${list}/entries`, `/public/lists/${list}`]) {
		expect(await whyFor(ada, path)).toEqual([wait]);
		expect(await whyFor(ben, path)).toEqual([null]);
	}
	expect(await (await ada.call("GET", "/me")).json()).toMatchObject({ photoWaits: wait });

	await env.DB.prepare("UPDATE people SET created_at = created_at - 3 * 86400 WHERE id = ?")
		.bind(ada.id)
		.run();
	expect(await outside(eve, shown)).toEqual(seen);
	expect(await whyFor(ada, `/lists/${list}/entries`)).toEqual([null]);
	expect(await (await ada.call("GET", "/me")).json()).toMatchObject({ photoWaits: null });
});

it("keeps the face of a new guest from everyone in a public list", async () => {
	const { ada, list, visit } = await shared("public");
	const guest = await person("Guest", { isNew: true });
	await giveFace(guest);
	const path = `/lists/${list}/people/${ada.id}/entries/${visit}/comments/${crypto.randomUUID()}`;
	expect(await guest.status("PUT", path, { words: "Hi" })).toBe(204);
	const { guests } = await (await ada.call("GET", `/lists/${list}/entries`)).json<Open>();
	expect(guests).toMatchObject([{ id: guest.id, photo: null }]);
	expect(await ada.status("GET", `/public/lists/${list}/people/${guest.id}/photo`)).toBe(404);
});

it("hides a visit's photos from outside once two people report it, until we have looked", async () => {
	const shown = await shared("public");
	const { ada, ben, eve, list, visit } = shown;
	const [one, two] = [await person("One"), await person("Two")];
	const what = { personId: ada.id, listId: list, entryId: visit };
	await report(one, what);
	await report(one, what);
	expect(await outside(eve, shown)).toEqual(seen);
	await report(two, what);
	expect(await outside(eve, shown)).toEqual({ ...hidden, face: seen.face });
	expect(await inside(ben, shown)).toEqual(all);
	expect(await whyFor(ada, `/lists/${list}/entries`)).toEqual([{ why: "reported" }]);
	expect(await whyFor(ben, `/lists/${list}/entries`)).toEqual([null]);
	// Someone who leaves afterwards still counts.
	expect(await two.status("POST", "/me/delete", {})).toBe(204);
	expect(await outside(eve, shown)).toEqual({ ...hidden, face: seen.face });

	await env.DB.prepare("UPDATE reports SET handled_at = unixepoch() WHERE person_id = ?")
		.bind(ada.id)
		.run();
	expect(await outside(eve, shown)).toEqual(seen);
});

it("hides someone's own photo once two people report them", async () => {
	const shown = await shared("public");
	const { ada, eve } = shown;
	await report(await person("One"), { personId: ada.id });
	await report(await person("Two"), { personId: ada.id });
	expect(await outside(eve, shown)).toEqual({ ...seen, face: hidden.face });
	expect(await (await ada.call("GET", "/me")).json()).toMatchObject({
		photoWaits: { why: "reported" },
	});
});

it("leaves lists for chosen people alone", async () => {
	const shown = await shared("people", true);
	const { ada, ben, list, visit } = shown;
	const kim = await person("Kim");
	expect(await join(kim, await ada.link(list))).toBe(200);
	const cat = await person("Cat");
	expect(await join(cat, await ada.link(list))).toBe(200);
	const what = { personId: ada.id, listId: list, entryId: visit };
	await report(kim, what);
	await report(cat, what);
	expect(await inside(ben, shown)).toEqual(all);
	expect(await whyFor(ada, `/lists/${list}/entries`)).toEqual([null]);
});
