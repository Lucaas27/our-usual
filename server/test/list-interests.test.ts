import { env } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import { join, person } from "./people.ts";
import type { Person } from "./people.ts";

type Entries = { entries: Array<{ id: string; interested?: Array<string> }> };

const send = async (who: Person, id: string, lists: Array<string>, changedAt = 1, kind = "want") =>
	expect(
		await who.status("POST", "/diary/changes", {
			changes: [
				{ id, kind, changedAt, body: { place: { name: "Noodle Arch" }, photos: [], lists } },
			],
		}),
	).toBe(204);

/** Alex's list, with Sam and Tom in it, and one place to try of Alex's. Eve is outside. */
async function shared(audience = "people") {
	const [alex, sam, tom, eve] = [
		await person("Alex"),
		await person("Sam"),
		await person("Tom"),
		await person("Eve"),
	];
	const list = await alex.make("Us", audience);
	for (const who of [sam, tom]) {
		expect(await join(who, await alex.link(list))).toBe(200);
	}
	await send(alex, "w", [list]);
	const path = `/lists/${list}/people/${alex.id}/entries/w/interested`;
	const mark = (who: Person) => who.status("PUT", path);
	const marked = async (who: Person) => {
		const { entries } = await (await who.call("GET", `/lists/${list}/entries`)).json<Entries>();
		return entries.find(({ id }) => id === "w")?.interested;
	};
	return { alex, sam, tom, eve, list, path, mark, marked };
}
const sorted = (...who: Array<Person>) => who.map(({ id }) => id).toSorted();
const kept = (list: string) =>
	env.DB.prepare("SELECT count(*) AS n FROM list_interests WHERE list_id = ?")
		.bind(list)
		.first("n");

it("shows everyone in the list who is interested, once each, and takes back only their own", async () => {
	const { alex, sam, path, mark, marked } = await shared();
	expect(await marked(alex)).toEqual([alex.id]);
	for (const who of [sam, sam, alex]) {
		expect(await mark(who)).toBe(204);
	}
	expect(await marked(alex)).toEqual(sorted(alex, sam));
	expect(await marked(sam)).toEqual(sorted(alex, sam));
	expect(await sam.status("DELETE", path)).toBe(204);
	expect(await sam.status("DELETE", path)).toBe(204);
	expect(await marked(sam)).toEqual([alex.id]);
});

it("counts whoever adds a place, until they take it back", async () => {
	const { alex, sam, list, path, marked } = await shared();
	expect(await marked(sam)).toEqual([alex.id]);
	expect(await alex.status("DELETE", path)).toBe(204);
	// Changing the place, or putting it in another list too, doesn't say it again here.
	const other = await alex.make("Other");
	await send(alex, "w", [list, other], 2);
	expect(await marked(sam)).toEqual([]);
	expect(await kept(other)).toBe(1);
	// Nor does a visit count.
	await send(alex, "v", [list], 1, "visit");
	expect(await kept(list)).toBe(0);
});

it("is only for places to try", async () => {
	const { alex, sam, list, path } = await shared();
	await send(alex, "v", [list], 1, "visit");
	expect(await sam.status("PUT", path.replace("/w/", "/v/"))).toBe(404);
	expect(await sam.status("PUT", path.replace("/w/", "/none/"))).toBe(404);
	const { entries } = await (await sam.call("GET", `/lists/${list}/entries`)).json<Entries>();
	expect(entries.find(({ id }) => id === "v")).not.toHaveProperty("interested");
});

it("keeps people outside out, also while the list is public", async () => {
	const { alex, sam, eve, list, mark, marked } = await shared("public");
	// Something that Eve can see, beside the place to try that she can't.
	await send(alex, "v", [list], 1, "visit");
	expect(await mark(sam)).toBe(204);
	expect(await mark(eve)).toBe(404);
	const outside = await (await eve.call("GET", `/public/lists/${list}`)).text();
	expect(outside).toContain('"id":"v"');
	expect(outside).not.toContain("interested");
	expect(outside).not.toContain(sam.id);
	// Someone who was only asked isn't in it yet.
	const asked = await person("Asked");
	const other = await alex.make("Other");
	await join(asked, await alex.link(other));
	expect(await alex.status("PUT", `/lists/${list}/people/${asked.id}`)).toBe(204);
	expect(await mark(asked)).toBe(404);
	// Nor may anyone say it while the list is closed to them.
	await alex.status("PUT", `/lists/${list}`, { name: "Us", audience: "me" });
	expect(await mark(sam)).toBe(404);
	expect(await marked(alex)).toEqual(sorted(alex, sam));
});

it("stops counting someone who leaves, is removed or deletes their account, for good", async () => {
	const { alex, sam, tom, list, mark, marked } = await shared();
	await mark(sam);
	await mark(tom);
	expect(await sam.status("DELETE", `/lists/${list}/people/${sam.id}`)).toBe(204);
	expect(await marked(alex)).toEqual(sorted(alex, tom));
	await join(sam, await alex.link(list));
	expect(await marked(alex)).toEqual(sorted(alex, tom));
	expect(await alex.status("DELETE", `/lists/${list}/people/${tom.id}`)).toBe(204);
	expect(await marked(alex)).toEqual([alex.id]);
	await mark(sam);
	expect(await sam.status("POST", "/me/delete", {})).toBe(204);
	expect(await marked(alex)).toEqual([alex.id]);
	expect(await kept(list)).toBe(1);
});

it("hides two people who are apart from each other, and leaves out anyone suspended", async () => {
	const { alex, sam, tom, list, mark, marked, path } = await shared();
	for (const who of [alex, sam, tom]) {
		await mark(who);
	}
	// In someone else's list both stay, without seeing each other.
	await sam.status("PUT", `/blocks/${tom.id}`);
	expect(await marked(sam)).toEqual(sorted(alex, sam));
	expect(await marked(tom)).toEqual(sorted(alex, tom));
	expect(await marked(alex)).toEqual(sorted(alex, sam, tom));
	await env.DB.prepare("INSERT INTO suspensions (person_id, for_good) VALUES (?, 0)")
		.bind(tom.id)
		.run();
	expect(await marked(alex)).toEqual(sorted(alex, sam));
	expect(await tom.status("PUT", path)).toBe(403);
	// In a list of the other's, whoever is blocked leaves, and this goes with them.
	await alex.status("PUT", `/blocks/${sam.id}`);
	expect(await marked(alex)).toEqual([alex.id]);
	expect(await kept(list)).toBe(2);
});

it("goes when the place leaves the list, whoever takes it out", async () => {
	const { alex, sam, list, path, mark, marked } = await shared();
	await mark(sam);
	await send(alex, "w", [list], 2);
	expect(await marked(alex)).toEqual(sorted(alex, sam));
	await send(alex, "w", [], 3);
	await send(alex, "w", [list], 4);
	expect(await marked(alex)).toEqual([alex.id]);
	await mark(sam);
	expect(await alex.status("DELETE", path.replace("/interested", ""))).toBe(204);
	expect(await kept(list)).toBe(0);
	expect(await mark(sam)).toBe(404);
});
