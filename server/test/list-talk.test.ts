import { env } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import { join, person } from "./people.ts";
import type { Person } from "./people.ts";

type Entry = {
	id: string;
	comments: Array<{ id: string; personId: string; words: string; at: number }>;
	reactions: Array<{ personId: string; reaction: string; at: number }>;
};
type Entries = { entries: Array<Entry>; asOf: number };

const visit = (id: string, lists: Array<string>, changedAt = 1) => ({
	id,
	kind: "visit",
	changedAt,
	body: { score: 8, photos: [], lists },
});
const send = async (who: Person, ...changes: Array<unknown>) =>
	expect(await who.status("POST", "/diary/changes", { changes })).toBe(204);

/** Alex and Sam share a list with one visit of Alex's in it. Eve is outside. */
async function shared() {
	const [alex, sam, eve] = [await person("Alex"), await person("Sam"), await person("Eve")];
	const list = await alex.make();
	await join(sam, await alex.link(list));
	await send(alex, visit("a", [list]));
	const entry = `/lists/${list}/people/${alex.id}/entries/a`;
	const read = async (who: Person) =>
		(await who.call("GET", `/lists/${list}/entries`)).json<Entries>();
	const say = async (who: Person, words: unknown, id: string = crypto.randomUUID()) =>
		who.status("PUT", `${entry}/comments/${id}`, { words });
	const said = async (who: Person) =>
		(await read(who)).entries[0]?.comments.map(({ words }) => words);
	return { alex, sam, eve, list, entry, read, say, said };
}

it("keeps comments in order, once each", async () => {
	const { alex, sam, read, say, said } = await shared();
	const id = crypto.randomUUID();
	expect(await say(sam, " You were right about the egg. ", id)).toBe(204);
	expect(await say(sam, "You were right about the egg.", id)).toBe(204);
	expect(await say(alex, "Told you!")).toBe(204);
	expect(await said(alex)).toEqual(["You were right about the egg.", "Told you!"]);
	expect((await read(alex)).entries[0]?.comments[0]).toEqual({
		id,
		personId: sam.id,
		words: "You were right about the egg.",
		at: expect.any(Number),
	});
	// Nobody can write over it, or learn from the answer that it is there.
	expect(await say(alex, "Something else", id)).toBe(404);
	expect((await said(alex))?.[0]).toBe("You were right about the egg.");
	for (const words of ["", "  ", "x".repeat(501), 5, null]) {
		expect(await say(sam, words)).toBe(400);
	}
});

it("lets only people in the list comment and react", async () => {
	const { alex, sam, eve, list, entry, say, read } = await shared();
	expect(await say(eve, "Hello")).toBe(404);
	expect(await eve.status("PUT", `${entry}/reactions/yum`)).toBe(404);
	const missing = entry.replace("entries/a", "entries/b");
	expect(await sam.status("PUT", `${missing}/comments/x`, { words: "Hello" })).toBe(404);
	expect(await sam.status("PUT", `${missing}/reactions/yum`)).toBe(404);
	await alex.status("PUT", `/lists/${list}`, { name: "Us", audience: "me" });
	expect(await say(sam, "Hello")).toBe(404);
	expect(await sam.status("PUT", `${entry}/reactions/yum`)).toBe(404);
	expect((await read(alex)).entries[0]).toMatchObject({ comments: [], reactions: [] });
});

it("lets the writer or the list's owner delete a comment, and nobody else", async () => {
	const { alex, sam, eve, list, say, said } = await shared();
	const tom = await person("Tom");
	await join(tom, await alex.link(list));
	await say(sam, "One", "one");
	await say(sam, "Two", "two");
	await say(alex, "Three", "three");
	const path = (id: string) => `/lists/${list}/comments/${id}`;
	for (const who of [tom, eve]) {
		expect(await who.status("DELETE", path("one"))).toBe(404);
	}
	expect(await sam.status("DELETE", path("three"))).toBe(404);
	expect(await sam.status("DELETE", path("one"))).toBe(204);
	expect(await alex.status("DELETE", path("two"))).toBe(204);
	expect(await said(alex)).toEqual(["Three"]);
	// Owning some other list gives no say here.
	const other = await eve.make("Mine");
	expect(await eve.status("DELETE", `/lists/${other}/comments/three`)).toBe(404);
	expect(await eve.status("DELETE", path("three"))).toBe(404);
	expect(await said(alex)).toEqual(["Three"]);
});

it("counts each reaction once a person, and takes back only their own", async () => {
	const { alex, sam, entry, read } = await shared();
	const all = async () =>
		(await read(alex)).entries[0]?.reactions.map(({ personId, reaction }) => [personId, reaction]);
	for (let time = 0; time < 2; time += 1) {
		expect(await sam.status("PUT", `${entry}/reactions/fire`)).toBe(204);
	}
	await alex.status("PUT", `${entry}/reactions/fire`);
	expect(await all()).toHaveLength(2);
	expect(await sam.status("DELETE", `${entry}/reactions/fire`)).toBe(204);
	expect(await all()).toEqual([[alex.id, "fire"]]);
	expect(await sam.status("PUT", `${entry}/reactions/angry`)).toBe(400);
});

it("keeps what was said when the visit changes, until it leaves the list", async () => {
	const { alex, sam, list, say, said, read } = await shared();
	await say(sam, "Nice");
	await send(alex, visit("a", [list], 2));
	expect(await said(sam)).toEqual(["Nice"]);
	await send(alex, visit("a", [], 3));
	await send(alex, visit("a", [list], 4));
	expect(await said(sam)).toEqual([]);
	expect((await read(sam)).entries).toHaveLength(1);
});

it("takes away what someone said when they leave or delete their account", async () => {
	const { alex, sam, list, entry, say, read } = await shared();
	const tom = await person("Tom");
	await join(tom, await alex.link(list));
	for (const who of [sam, tom]) {
		await say(who, "Hello");
		await who.status("PUT", `${entry}/reactions/yum`);
	}
	await sam.status("DELETE", `/lists/${list}/people/${sam.id}`);
	await tom.status("POST", "/me/delete", {});
	expect((await read(alex)).entries[0]).toMatchObject({ comments: [], reactions: [] });
});

const news = async (who: Person) => (await who.read()).lists[0]?.news;
/** As if everything so far happened a while ago, all in the same second. */
const wait = () => {
	const then = Math.floor(Date.now() / 1000) - 100;
	return env.DB.batch(
		[
			"UPDATE list_people SET joined_at = ?1, seen_at = iif(seen_at IS NULL, NULL, ?1)",
			"UPDATE list_entries SET added_at = ?1",
			"UPDATE list_comments SET created_at = ?1",
			"UPDATE list_reactions SET created_at = ?1",
		].map((step) => env.DB.prepare(step).bind(then)),
	);
};

it("counts what others added since someone last looked", async () => {
	const { alex, sam, eve, list, entry, say, read } = await shared();
	// As when the clock ticks between joining and the first visit.
	await env.DB.prepare("UPDATE list_entries SET added_at = added_at + 1").run();
	await wait();
	await send(alex, visit("b", [list]));
	await say(alex, "Try it");
	await alex.status("PUT", `${entry}/reactions/fire`);
	expect(await news(sam)).toBe(3);
	expect(await news(alex)).toBe(0);

	await wait();
	const { asOf } = await read(sam);
	expect(await sam.status("PUT", `/lists/${list}/seen`, { at: asOf })).toBe(204);
	expect(await news(sam)).toBe(0);
	// An older look that arrives late doesn't make it new again.
	await sam.status("PUT", `/lists/${list}/seen`, { at: 5 });
	expect(await news(sam)).toBe(0);
	// Nor can a phone whose clock is wrong miss what comes next.
	await sam.status("PUT", `/lists/${list}/seen`, { at: asOf + 1_000_000 });
	await wait();
	await say(alex, "And this");
	expect(await news(sam)).toBe(1);

	// While the list is private, only what was said about the owner's own visits is news.
	const own = `/lists/${list}/people/${sam.id}/entries/s`;
	await send(sam, visit("s", [list]));
	await sam.status("PUT", `${own}/reactions/yum`);
	await sam.status("PUT", `${entry}/reactions/yum`);
	expect(await news(alex)).toBe(3);
	const change = (audience: string) =>
		alex.status("PUT", `/lists/${list}`, { name: "Us", audience });
	await change("me");
	expect(await news(alex)).toBe(1);
	await change("people");
	expect(await news(alex)).toBe(3);

	expect(await eve.status("PUT", `/lists/${list}/seen`, { at: asOf })).toBe(404);
	expect(await sam.status("PUT", `/lists/${list}/seen`, { at: "now" })).toBe(400);
});
