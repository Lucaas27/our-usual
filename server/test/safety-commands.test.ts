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
	expect((await type(`live take-out ${id}`)).text).toBe("That report isn’t about a visit.");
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
