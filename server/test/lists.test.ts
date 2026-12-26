import { env } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import { hashOf } from "../src/keys.ts";
import { join, person, request } from "./people.ts";
import type { List, Person } from "./people.ts";

const names = (list?: List) => list?.people.map(({ name }) => name).toSorted();

it("keeps a new list to its owner", async () => {
	const [alex, sam] = [await person("Alex"), await person("Sam")];
	const list = await alex.make("Best flat whites", "me");
	expect((await alex.read()).lists).toMatchObject([
		{ id: list, name: "Best flat whites", audience: "me", ownerId: alex.id },
	]);
	expect(await sam.read()).toEqual({ lists: [], invitations: [] });
	expect((await request("GET", "/lists")).status).toBe(401);
});

it("makes one list when a phone asks twice, and changes it after that", async () => {
	const alex = await person("Alex");
	const list = await alex.make("Us");
	expect(
		await alex.status("PUT", `/lists/${list}`, { name: " Our   places ", audience: "people" }),
	).toBe(204);
	expect((await alex.read()).lists.map(({ name }) => name)).toEqual(["Our places"]);
	for (const body of [
		{ name: " ", audience: "me" },
		{ name: "x".repeat(51), audience: "me" },
		{ name: "Us", audience: "everyone" },
		{},
	]) {
		expect(await alex.status("PUT", `/lists/${list}`, body)).toBe(400);
	}
	expect(await alex.status("PUT", "/lists/not-an-id", { name: "Us", audience: "me" })).toBe(404);
});

it("lets one person in with a link, once", async () => {
	const [alex, sam, tom] = [await person("Alex"), await person("Sam"), await person("Tom")];
	const list = await alex.make();
	const code = await alex.link(list);
	// Before signing in, someone can see who is asking.
	expect(await (await request("GET", `/invitations/${code}`)).json()).toEqual({
		name: "Us",
		audience: "people",
		from: "Alex",
	});
	expect(await join(sam, code)).toBe(200);
	expect(names((await sam.read()).lists[0])).toEqual(["Alex", "Sam"]);
	expect(await join(tom, code)).toBe(404);
	expect((await request("GET", `/invitations/${code}`)).status).toBe(404);
	expect((await tom.read()).lists).toEqual([]);
});

it("lets only one in when two open the link at the same moment", async () => {
	const [alex, sam, tom] = [await person("Alex"), await person("Sam"), await person("Tom")];
	const code = await alex.link(await alex.make());
	expect((await Promise.all([join(sam, code), join(tom, code)])).toSorted((a, b) => a - b)).toEqual(
		[200, 404],
	);
	expect((await alex.read()).lists[0]?.people).toHaveLength(2);
});

it("doesn't use up a link when someone in the list opens it", async () => {
	const [alex, sam] = [await person("Alex"), await person("Sam")];
	const code = await alex.link(await alex.make());
	expect(await join(alex, code)).toBe(200);
	expect(await join(sam, code)).toBe(200);
});

it("refuses an old link", async () => {
	const [alex, sam] = [await person("Alex"), await person("Sam")];
	const code = await alex.link(await alex.make());
	await env.DB.prepare("UPDATE list_links SET expires_at = unixepoch() - 1 WHERE code_hash = ?")
		.bind(await hashOf(code))
		.run();
	expect((await request("GET", `/invitations/${code}`)).status).toBe(404);
	expect(await join(sam, code)).toBe(404);
});

it("lets only the owner change a list, invite, or remove someone else", async () => {
	const [alex, sam, tom] = [await person("Alex"), await person("Sam"), await person("Tom")];
	const list = await alex.make();
	await join(sam, await alex.link(list));
	await join(tom, await alex.link(list));
	for (const who of [sam, await person("Eve")]) {
		expect(await who.status("PUT", `/lists/${list}`, { name: "Mine", audience: "me" })).toBe(404);
		expect(await who.status("POST", `/lists/${list}/links`)).toBe(404);
		expect(await who.status("PUT", `/lists/${list}/people/${tom.id}`)).toBe(404);
		expect(await who.status("DELETE", `/lists/${list}/people/${tom.id}`)).toBe(404);
		expect(await who.status("DELETE", `/lists/${list}`)).toBe(404);
	}
	const after = (await alex.read()).lists[0];
	expect(after?.name).toBe("Us");
	expect(names(after)).toEqual(["Alex", "Sam", "Tom"]);
});

it("shuts someone out as soon as they are removed, and lets people leave", async () => {
	const [alex, sam, tom] = [await person("Alex"), await person("Sam"), await person("Tom")];
	const list = await alex.make();
	await join(sam, await alex.link(list));
	await join(tom, await alex.link(list));
	expect(await alex.status("DELETE", `/lists/${list}/people/${sam.id}`)).toBe(204);
	expect((await sam.read()).lists).toEqual([]);
	expect(await tom.status("DELETE", `/lists/${list}/people/${tom.id}`)).toBe(204);
	expect(names((await alex.read()).lists[0])).toEqual(["Alex"]);
	// The owner can delete the list, but not leave it with nobody in charge.
	expect(await alex.status("DELETE", `/lists/${list}/people/${alex.id}`)).toBe(409);
});

it("hides a list from everyone else while it is private, and stops its links", async () => {
	const [alex, sam, tom] = [await person("Alex"), await person("Sam"), await person("Tom")];
	const list = await alex.make();
	await join(sam, await alex.link(list));
	const code = await alex.link(list);
	await alex.status("PUT", `/lists/${list}`, { name: "Us", audience: "me" });
	expect((await sam.read()).lists).toEqual([]);
	expect((await request("GET", `/invitations/${code}`)).status).toBe(404);
	expect(await join(tom, code)).toBe(404);
	expect(await alex.status("POST", `/lists/${list}/links`)).toBe(409);
	// Shared again, the old link stays dead.
	await alex.status("PUT", `/lists/${list}`, { name: "Us", audience: "people" });
	expect((await request("GET", `/invitations/${code}`)).status).toBe(404);
	expect(await join(tom, code)).toBe(404);
	expect(await join(tom, await alex.link(list))).toBe(200);
});

it("lets the owner stop the links of one list that nobody has used", async () => {
	const [alex, sam, tom] = [await person("Alex"), await person("Sam"), await person("Tom")];
	const [list, other] = [await alex.make(), await alex.make("Other")];
	await join(sam, await alex.link(list));
	const codes = [await alex.link(list), await alex.link(list)];
	const kept = await alex.link(other);
	const linksOf = async (who: Person) =>
		(await who.read()).lists.find(({ id }) => id === list)?.links;
	expect([await linksOf(alex), await linksOf(sam)]).toEqual([2, 0]);
	for (const who of [sam, tom]) {
		expect(await who.status("DELETE", `/lists/${list}/links`)).toBe(404);
	}
	expect((await request("DELETE", `/lists/${list}/links`)).status).toBe(401);
	expect(await linksOf(alex)).toBe(2);
	// A second time does no harm.
	expect(await alex.status("DELETE", `/lists/${list}/links`)).toBe(204);
	expect(await alex.status("DELETE", `/lists/${list}/links`)).toBe(204);
	expect(await linksOf(alex)).toBe(0);
	for (const code of codes) {
		expect((await request("GET", `/invitations/${code}`)).status).toBe(404);
		expect(await join(tom, code)).toBe(404);
	}
	// Whoever is in stays in, and so do the links of another list.
	expect(names((await alex.read()).lists.find(({ id }) => id === list))).toEqual(["Alex", "Sam"]);
	expect(await join(tom, kept)).toBe(200);
});

it("stops a list's links when its owner removes someone, but not when someone leaves", async () => {
	const [alex, sam, tom] = [await person("Alex"), await person("Sam"), await person("Tom")];
	const list = await alex.make();
	await join(sam, await alex.link(list));
	const code = await alex.link(list);
	// Nobody was removed by either of these.
	expect(await sam.status("DELETE", `/lists/${list}/people/${sam.id}`)).toBe(204);
	expect(await alex.status("DELETE", `/lists/${list}/people/${tom.id}`)).toBe(404);
	expect(await join(sam, code)).toBe(200);
	const next = await alex.link(list);
	expect(await alex.status("DELETE", `/lists/${list}/people/${sam.id}`)).toBe(204);
	expect(await join(sam, next)).toBe(404);
});

it("invites people you know, who can say yes or no", async () => {
	const [alex, sam, tom] = [await person("Alex"), await person("Sam"), await person("Tom")];
	const first = await alex.make();
	await join(sam, await alex.link(first));
	await join(tom, await alex.link(first));
	const second = await alex.make("Lisbon, May");
	for (const { id } of [sam, tom]) {
		expect(await alex.status("PUT", `/lists/${second}/people/${id}`)).toBe(204);
	}
	const asked = await sam.read();
	expect(asked.invitations).toEqual([
		{ id: second, name: "Lisbon, May", audience: "people", from: "Alex" },
	]);
	expect(asked.lists.map(({ id }) => id)).toEqual([first]);

	expect(await sam.status("POST", `/lists/${second}/join`)).toBe(204);
	expect(await tom.status("DELETE", `/lists/${second}/people/${tom.id}`)).toBe(204);
	const after = (await sam.read()).lists.find(({ id }) => id === second);
	expect(names(after)).toEqual(["Alex", "Sam"]);
	expect(await tom.status("POST", `/lists/${second}/join`)).toBe(404);
});

it("shows only the owner who hasn't answered yet", async () => {
	const [alex, sam, tom] = [await person("Alex"), await person("Sam"), await person("Tom")];
	const first = await alex.make();
	await join(tom, await alex.link(first));
	const second = await alex.make("Lisbon, May");
	await join(sam, await alex.link(second));
	await alex.status("PUT", `/lists/${second}/people/${tom.id}`);
	const seenBy = async (who: Person) =>
		names((await who.read()).lists.find(({ id }) => id === second));
	expect(await seenBy(alex)).toEqual(["Alex", "Sam", "Tom"]);
	expect(await seenBy(sam)).toEqual(["Alex", "Sam"]);
});

it("can't be used to invite a stranger, or to find out who exists", async () => {
	const [alex, eve] = [await person("Alex"), await person("Eve")];
	const list = await alex.make();
	const nobody = crypto.randomUUID();
	for (const id of [eve.id, nobody]) {
		expect(await alex.status("PUT", `/lists/${list}/people/${id}`)).toBe(404);
	}
	// Asking doesn't make you someone they know.
	expect(await eve.read()).toEqual({ lists: [], invitations: [] });
});

it("has room for ten people, counting those who were asked", async () => {
	const alex = await person("Alex");
	const first = await alex.make();
	const list = await alex.make("Big");
	const others = await Promise.all(Array.from({ length: 10 }, (_, n) => person(`P${n}`)));
	for (const who of others.slice(0, 9)) {
		expect(await join(who, await alex.link(list))).toBe(200);
	}
	const last = others[9];
	const code = await alex.link(list);
	expect(await join(last, code)).toBe(409);
	await join(last, await alex.link(first));
	expect(await alex.status("PUT", `/lists/${list}/people/${last.id}`)).toBe(409);
	// The link still works once there is room.
	await others[0].status("DELETE", `/lists/${list}/people/${others[0].id}`);
	expect(await join(last, code)).toBe(200);
});

it("shows a face only to people who share a list", async () => {
	const [alex, sam, eve] = [await person("Alex"), await person("Sam"), await person("Eve")];
	const file = `people/${sam.id}/face.jpg`;
	await env.PHOTOS.put(file, new Uint8Array([0xff, 0xd8, 0xff, 1, 0xff, 0xd9]));
	await env.DB.prepare("UPDATE people SET photo = ? WHERE id = ?").bind(file, sam.id).run();
	const list = await alex.make();
	const path = `/people/${sam.id}/photo`;
	expect(await alex.status("GET", path)).toBe(404);
	await join(sam, await alex.link(list));
	const photo = await alex.call("GET", path);
	expect(photo.status).toBe(200);
	expect(photo.headers.get("Cache-Control")).toBe("no-store");
	expect((await alex.read()).lists[0]?.people.find(({ id }) => id === sam.id)?.photo).toBe(
		await hashOf(file),
	);
	expect(await eve.status("GET", path)).toBe(404);
	await alex.status("DELETE", `/lists/${list}/people/${sam.id}`);
	expect(await alex.status("GET", path)).toBe(404);
});

it("deletes a list for everyone, and with its owner's account", async () => {
	const [alex, sam] = [await person("Alex"), await person("Sam")];
	const [one, two] = [await alex.make("One"), await alex.make("Two")];
	await join(sam, await alex.link(one));
	await join(sam, await alex.link(two));
	expect(await alex.status("DELETE", `/lists/${one}`)).toBe(204);
	expect((await sam.read()).lists.map(({ name }) => name)).toEqual(["Two"]);
	expect(await alex.status("POST", "/me/delete", {})).toBe(204);
	expect(await sam.read()).toEqual({ lists: [], invitations: [] });
});

/** Lists put straight into the database, because making this many would meet the other limit. */
const fill = (owner: Person, count: number, member?: Person) =>
	env.DB.batch(
		Array.from({ length: count }, () => crypto.randomUUID()).flatMap((id) => [
			env.DB.prepare(
				"INSERT INTO lists (id, owner_id, name, audience) VALUES (?, ?, 'Us', 'people')",
			).bind(id, owner.id),
			env.DB.prepare(
				"INSERT INTO list_people (list_id, person_id, joined_at) VALUES (?, ?, unixepoch())",
			).bind(id, (member ?? owner).id),
		]),
	);
const errorOf = async (response: Response) => (await response.json<{ error: string }>()).error;

it("says so when someone has as many lists as they can make, and still lets them change one", async () => {
	const alex = await person("Alex");
	const list = await alex.make();
	await fill(alex, 99);
	const more = await alex.call("PUT", `/lists/${crypto.randomUUID()}`, {
		name: "Us",
		audience: "me",
	});
	expect([more.status, await errorOf(more)]).toEqual([409, "too_many_lists"]);
	expect(await alex.status("PUT", `/lists/${list}`, { name: "Ours", audience: "me" })).toBe(204);
});

const look = (body?: unknown) => request("POST", "/invitations/look", undefined, body);
it("takes the code of a link in a body too, where no record of addresses keeps it", async () => {
	const [alex, sam, tom] = [await person("Alex"), await person("Sam"), await person("Tom")];
	const list = await alex.make("Us", "public");
	const code = await alex.link(list);
	expect(await (await look({ code })).json()).toEqual({
		name: "Us",
		audience: "public",
		from: "Alex",
	});
	for (const body of [undefined, null, {}, { code: 7 }, { code: "join" }]) {
		expect((await look(body)).status).toBe(404);
	}
	expect((await request("POST", "/invitations/join", undefined, { code })).status).toBe(401);
	const joined = await sam.call("POST", "/invitations/join", { code, shown: true });
	expect(await joined.json()).toEqual({ id: list });
	expect((await sam.read()).lists[0]).toMatchObject({ id: list, shown: true });
	expect(await tom.status("POST", "/invitations/join", { code })).toBe(404);
	expect((await look({ code })).status).toBe(404);
});

it("lets nobody into more than 200 lists, and keeps the link for later", async () => {
	const [alex, sam] = [await person("Alex"), await person("Sam")];
	const [first, second] = [await alex.make(), await alex.make()];
	expect(await join(sam, await alex.link(first))).toBe(200);
	await fill(await person("Tom"), 199, sam);
	const code = await alex.link(second);
	const full = await sam.call("POST", `/invitations/${code}/join`);
	expect([full.status, await errorOf(full)]).toEqual([409, "too_many_lists"]);
	expect(await alex.status("PUT", `/lists/${second}/people/${sam.id}`)).toBe(204);
	expect(await sam.status("POST", `/lists/${second}/join`)).toBe(409);
	expect(
		await sam.status("PUT", `/lists/${crypto.randomUUID()}`, { name: "Us", audience: "me" }),
	).toBe(409);
	expect(await sam.status("DELETE", `/lists/${first}/people/${sam.id}`)).toBe(204);
	expect(await join(sam, code)).toBe(200);
});

it("keeps at most 20 unused links for a list", async () => {
	const alex = await person("Alex");
	const list = await alex.make();
	for (let n = 0; n < 20; n += 1) {
		await alex.link(list);
	}
	const more = await alex.call("POST", `/lists/${list}/links`);
	expect([more.status, await errorOf(more)]).toEqual([409, "too_many_links"]);
	await env.DB.prepare("UPDATE list_links SET expires_at = 1 WHERE list_id = ?").bind(list).run();
	await alex.link(list);
});

it("slows down one person who changes too much, but not their reading or anyone else", async () => {
	const [alex, sam] = [await person("Alex"), await person("Sam")];
	const list = await alex.make();
	const path = `/lists/${list}/people/${alex.id}/entries/none/reactions/yum`;
	// More than two minutes' worth, in case a new minute begins halfway and the count starts again.
	const answers = await Promise.all(Array.from({ length: 125 }, () => alex.status("PUT", path)));
	expect(answers).toContain(404);
	expect(answers).toContain(429);
	expect((await alex.read()).lists).toHaveLength(1);
	expect(await alex.status("PUT", `/lists/${list}/seen`, { at: 1 })).toBe(204);
	await sam.make();
});
