import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vite-plus/test";
import { databases, run } from "../safety/commands.ts";
import type { Step } from "../safety/commands.ts";
import { join, person } from "./people.ts";
import type { Person } from "./people.ts";

beforeEach(async () => {
	await env.DB.prepare("DELETE FROM reports").run();
});

/** Runs a command on the tests' own database, and gives what it printed. Nothing calls Cloudflare. */
async function type(words: string, answer = "yes") {
	const printed: Array<string> = [];
	const asked: Array<string> = [];
	const isDone = await run(words.split(" "), {
		query: async (database: string, steps: Array<Step>) => {
			asked.push(database);
			const results = await env.DB.batch<Record<string, string | number | null>>(
				steps.map(({ sql, params = [] }) => env.DB.prepare(sql).bind(...params)),
			);
			return results.map((one) => one.results);
		},
		ask: async () => answer,
		print: (line) => printed.push(line),
	});
	return { isDone, text: printed.join("\n"), asked };
}

const report = async (who: Person, body: object) => {
	const id = crypto.randomUUID();
	expect(await who.status("PUT", `/reports/${id}`, { reason: "unkind", ...body })).toBe(204);
	return id;
};
type Entries = { entries: Array<{ id: string; comments: Array<{ words: string }> }> };
const inside = async (who: Person, list: string) =>
	(await (await who.call("GET", `/lists/${list}/entries`)).json<Entries>()).entries;

/** Sam's visit in a list with Alex and Kim, in a public one, and in one of his own. */
async function shared() {
	const [alex, kim, sam] = [await person("Alex"), await person("Kim"), await person("Sam")];
	const [us, open, own] = [
		await sam.make("Us"),
		await sam.make("Open", "public"),
		await sam.make("Mine", "me"),
	];
	for (const who of [alex, kim]) {
		expect(await join(who, await sam.link(us))).toBe(200);
	}
	const body = {
		place: { name: "Place" },
		dishes: ["Pie"],
		photos: ["p.jpg"],
		lists: [us, open, own],
	};
	const send = (changedAt: number) =>
		sam.status("POST", "/diary/changes", {
			changes: [{ id: "s", kind: "visit", changedAt, body }],
		});
	expect(await send(1)).toBe(204);
	const comment = crypto.randomUUID();
	const path = `/lists/${us}/people/${sam.id}/entries/s/comments/${comment}`;
	expect(await sam.status("PUT", path, { words: "Unkind\u001B[2J" })).toBe(204);
	const visit = { personId: sam.id, listId: us, entryId: "s" };
	return { alex, kim, sam, us, open, own, send, visit, comment: { ...visit, commentId: comment } };
}
const openReports = () =>
	env.DB.prepare("SELECT count(*) AS n FROM reports WHERE handled_at IS NULL").first("n");

it("shows what is waiting, and can't be steered by what someone wrote", async () => {
	expect((await type("live reports")).text).toBe("Nothing is waiting.");
	const { alex, sam, visit, comment } = await shared();
	const [first, second] = [await report(alex, comment), await report(alex, visit)];
	const third = await report(alex, { personId: sam.id });
	const { isDone, text, asked } = await type("live reports");
	expect(isDone).toBe(true);
	expect(asked).toEqual([databases.live]);
	expect(text).toContain("“Unkind [2J”");
	expect(text).not.toContain("\u001B");
	for (const next of [`delete-comment ${first}`, `take-out ${second}`, `close ${third}`, sam.id]) {
		expect(text).toContain(next);
	}
	expect(text).toContain("Place:  Place\n  Dishes: Pie");
	expect(text).toContain(`people/${sam.id}/reports/${second}/p.jpg`);
	// Whoever sent it stays out of it.
	expect(text).not.toContain("Alex");
});

it("changes nothing without a yes, a server, or a report that is there", async () => {
	const { alex, us, comment } = await shared();
	const id = await report(alex, comment);
	const no = await type(`live delete-comment ${id}`, "y");
	expect(no.isDone).toBe(false);
	expect(no.text).toMatch(
		/On the LIVE server:\nDeletes this comment of Sam’s.*Nothing was changed\.$/s,
	);
	for (const words of [
		`delete-comment ${id}`,
		`prod close ${id}`,
		"live close",
		"live constructor x",
		"live",
	]) {
		const { isDone, text, asked } = await type(words);
		expect([isDone, asked]).toEqual([false, []]);
		expect(text).toContain("Say which server");
	}
	expect((await type("test close nothing")).text).toBe(
		"There is no such report on the test server.",
	);
	expect((await type(`live take-out ${id}`)).text).toBe(
		"That report isn’t about a visit or a place to try.",
	);
	expect(await openReports()).toBe(1);
	expect((await inside(alex, us))[0]?.comments).toEqual([]);
});

it("deletes the reported comment only, and closes every report of it", async () => {
	const { alex, kim, sam, us, visit, comment } = await shared();
	const id = await report(alex, comment);
	await report(kim, comment);
	await report(kim, { personId: sam.id });
	const path = `/lists/${us}/people/${sam.id}/entries/s/comments/${crypto.randomUUID()}`;
	expect(await sam.status("PUT", path, { words: "Kind" })).toBe(204);
	expect((await type(`live delete-comment ${id}`)).isDone).toBe(true);
	expect(await inside(sam, us)).toMatchObject([{ id: "s", comments: [{ words: "Kind" }] }]);
	expect(await openReports()).toBe(1);
	expect((await type(`live delete-comment ${id}`)).text).toContain("gone already");
	expect((await type(`live delete-comment ${await report(alex, visit)}`)).text).toContain(
		"isn’t about a comment",
	);
});

it("takes a visit out where it was reported and wherever it is public, for good", async () => {
	const { alex, sam, us, open, own, send, visit } = await shared();
	const id = await report(alex, visit);
	expect((await type(`live take-out ${id}`)).text).toContain("out of 2 lists");
	await send(2);
	expect(await inside(sam, us)).toEqual([]);
	expect(await inside(sam, open)).toEqual([]);
	// Nobody else can open this one.
	expect(await inside(sam, own)).toHaveLength(1);
	expect(await openReports()).toBe(0);
	expect((await type(`live take-out ${id}`)).isDone).toBe(false);
});

it("closes a report and leaves what it is about", async () => {
	const { alex, kim, sam, us, visit } = await shared();
	const id = await report(alex, visit);
	await report(kim, visit);
	expect((await type(`test close ${id}`)).asked).toEqual([databases.test, databases.test]);
	expect(await inside(sam, us)).toHaveLength(1);
	expect(await openReports()).toBe(0);
	expect((await type(`test close ${id}`)).text).toBe("That report is closed already.");
});

it("suspends, bans and lifts, and never makes a ban lighter by mistake", async () => {
	const { alex, sam, us } = await shared();
	const how = async () =>
		(await (await sam.call("GET", "/me")).json<{ suspended: string | null }>()).suspended;
	const suspended = await type(`live suspend ${sam.id}`);
	expect(suspended.text).toContain("Suspends Sam.");
	expect(suspended.text).toContain("2 lists of theirs close");
	expect(await how()).toBe("suspended");
	expect(await alex.status("GET", `/lists/${us}/entries`)).toBe(404);
	expect((await type(`live suspend ${sam.id}`)).text).toBe("They are suspended already.");
	expect((await type(`live ban ${sam.id}`)).isDone).toBe(true);
	expect(await how()).toBe("banned");
	// Their phones must never take it for a deleted account, and erase the diary.
	expect(await env.DB.prepare("SELECT count(*) AS n FROM deleted_sessions").first("n")).toBe(0);
	expect((await type(`live suspend ${sam.id}`)).text).toBe("They are banned already.");
	expect((await type(`live lift ${sam.id}`)).isDone).toBe(true);
	expect(await how()).toBeNull();
	expect(await inside(alex, us)).toHaveLength(1);
	expect((await type(`live lift ${sam.id}`)).text).toBe("They aren’t suspended.");
	expect((await type("live ban nobody")).text).toBe("There is no such person on the live server.");
});

it("shows banned sign-ins, and lets one back", async () => {
	expect((await type("live banned")).text).toBe("There are none.");
	await env.DB.prepare("INSERT INTO banned_sign_ins (hash) VALUES ('abc')").run();
	expect((await type("live banned")).text).toContain("let-back abc");
	expect((await type("live let-back ab")).text).toBe(
		"There is no such sign-in on the live server.",
	);
	expect((await type("live let-back abc")).isDone).toBe(true);
	expect((await type("live banned")).text).toBe("There are none.");
});

it("says when a reported thing was gone, and never deletes someone else's comment", async () => {
	const { alex, kim, sam, us, visit, comment } = await shared();
	const wrong = await report(alex, { ...comment, personId: kim.id });
	expect((await type("live reports")).text).toContain("Gone:");
	expect((await type(`live delete-comment ${wrong}`)).text).toContain("gone already");
	expect(await inside(sam, us)).toMatchObject([{ comments: [{ id: comment.commentId }] }]);
	await env.DB.prepare("DELETE FROM reports").run();
	await report(alex, { ...visit, entryId: "nothing" });
	expect((await type("live reports")).text).toContain("Gone:");
	await env.DB.prepare("DELETE FROM reports").run();
	await report(alex, visit);
	expect((await type("live reports")).text).not.toContain("Gone:");
});

it("puts a child in danger first, says what to do, and gives no address of a photo", async () => {
	const { alex, kim, sam, visit } = await shared();
	await report(kim, { personId: sam.id });
	const id = await report(alex, { ...visit, reason: "child_in_danger", details: "Look\u001B[2J" });
	const { text } = await type("live reports");
	expect(text).toMatch(/^FIRST: A visit, reported as a child may be in danger/);
	expect(text).toContain("Added by whoever reported it: “Look [2J”");
	expect(text).toContain(`ban ${sam.id}, then hold ${id}`);
	expect(text).toContain("Photos: 1, kept with the report");
	expect(text).not.toContain(`people/${sam.id}/reports/${id}`);
	for (const command of ["close", "take-out"]) {
		expect((await type(`live ${command} ${id}`, "no")).text).toContain("use hold first");
	}
	await type(`live hold ${id}`);
	expect((await type("live reports")).text).toContain(`sent ${id} REFERENCE`);
	expect((await type(`live close ${id}`)).text).not.toContain("use hold first");
});

it("renames a reported list or closes it to others, and only closes reports of that list", async () => {
	const { alex, kim, sam, us, open } = await shared();
	await sam.link(us);
	const [first, second] = [
		await report(alex, { personId: sam.id, listId: us }),
		await report(kim, { personId: sam.id, listId: open }),
	];
	await report(kim, { personId: sam.id });
	const { text } = await type("live reports");
	expect(text).toContain("The name of a list, reported as unkind");
	expect(text).toContain(`rename-list ${first}, or make-private ${first}, or close ${first}`);
	const nameOf = async (list: string) => (await sam.read()).lists.find(({ id }) => id === list);
	expect((await type(`live rename-list ${first}`)).text).toContain("list “Us” to “List”");
	expect(await nameOf(us)).toMatchObject({ name: "List", audience: "people" });
	expect(await openReports()).toBe(2);
	expect((await type(`live make-private ${second}`)).isDone).toBe(true);
	expect(await nameOf(open)).toMatchObject({ name: "Open", audience: "me", links: 0 });
	expect(await nameOf(us)).toMatchObject({ audience: "people", links: 1 });
	expect(await openReports()).toBe(1);
	expect((await type(`live make-private ${second}`)).text).toContain("Only its owner");
	const person = await report(alex, { personId: sam.id });
	expect((await type(`live rename-list ${person}`)).text).toContain("isn’t about a list");
});

it("takes out a place to try", async () => {
	const { alex, sam, us } = await shared();
	const body = { place: { name: "Rude Place" }, lists: [us] };
	const changes = [{ id: "w", kind: "want", changedAt: 1, body }];
	expect(await sam.status("POST", "/diary/changes", { changes })).toBe(204);
	const id = await report(alex, { personId: sam.id, listId: us, entryId: "w" });
	const { text } = await type("live reports");
	expect(text).toContain("A place to try, reported as unkind");
	expect(text).toContain("Place:  Rude Place");
	expect((await type(`live take-out ${id}`)).isDone).toBe(true);
	expect((await inside(sam, us)).map((one) => one.id)).toEqual(["s"]);
});

it("removes a profile photo, and writes down what was done without whose it was", async () => {
	const { alex, sam, visit } = await shared();
	const face = `people/${sam.id}/face.jpg`;
	await env.DB.prepare("UPDATE people SET photo = ? WHERE id = ?").bind(face, sam.id).run();
	await env.DB.prepare("DELETE FROM safety_log").run();
	const [person, other] = [await report(alex, { personId: sam.id }), await report(alex, visit)];
	expect((await type(`live remove-photo ${other}`)).text).toContain("isn’t about a person");
	expect((await type(`live remove-photo ${person}`)).text).toContain("deletes it, for good");
	expect((await type(`live remove-photo ${person}`)).text).toContain("no profile photo any more");
	// The server deletes the file, once what is held is copied.
	expect(await env.DB.prepare("SELECT key FROM removed_photos").first("key")).toBe(face);
	expect(await openReports()).toBe(1);
	await type(`live suspend ${sam.id}`);
	await type(`live close ${other}`, "no");
	const { results } = await env.DB.prepare("SELECT action, about, via FROM safety_log").all();
	expect(results).toEqual([
		{ action: "remove-photo", about: person, via: "command" },
		{ action: "suspend", about: null, via: "command" },
	]);
});
