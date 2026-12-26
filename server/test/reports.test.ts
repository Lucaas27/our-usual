import { createExecutionContext, createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import app from "../src/index.ts";
import { mail, person, testEnv } from "./people.ts";
import type { Person } from "./people.ts";

beforeEach(async () => {
	mail.mockReset().mockResolvedValue({ messageId: "m" });
	await env.DB.prepare("DELETE FROM reports").run();
});
afterEach(() => {
	vi.restoreAllMocks();
});

const report = (who: Person, body: object) =>
	who.status("PUT", `/reports/${crypto.randomUUID()}`, body);
const count = () => env.DB.prepare("SELECT count(*) AS n FROM reports").first<number>("n");
/** As if every report, and every reminder, came this much earlier. */
const letPass = (hours: number) =>
	env.DB.prepare("UPDATE reports SET created_at = created_at - ?1, reminded_at = reminded_at - ?1")
		.bind(hours * 60 * 60)
		.run();
const check = () => app.scheduled(createScheduledController(), testEnv, createExecutionContext());
const handleAll = () => env.DB.prepare("UPDATE reports SET handled_at = unixepoch()").run();

/** A visit of Sam's, with a comment of his, in a list he shares with Alex. */
async function shared() {
	const [alex, sam] = [await person("Alex"), await person("Sam")];
	const list = await sam.make();
	const code = await sam.link(list);
	expect(await alex.status("POST", `/invitations/${code}/join`)).toBe(200);
	const body = { place: { name: "Place" }, photos: [], lists: [list] };
	const changes = [{ id: "s", kind: "visit", changedAt: 1, body }];
	expect(await sam.status("POST", "/diary/changes", { changes })).toBe(204);
	const comment = crypto.randomUUID();
	const path = `/lists/${list}/people/${sam.id}/entries/s/comments/${comment}`;
	expect(await sam.status("PUT", path, { words: "Hi" })).toBe(204);
	const visit = { reason: "unkind", personId: sam.id, listId: list, entryId: "s" };
	return { alex, sam, visit, comment: { ...visit, commentId: comment } };
}

it("makes one report of the same thing, and sends one email", async () => {
	const { alex, sam, visit, comment } = await shared();
	const profile = { reason: "spam", personId: sam.id };
	for (const what of [comment, visit, profile]) {
		expect(await report(alex, what)).toBe(204);
		expect(await report(alex, { ...what, reason: "other" })).toBe(204);
	}
	expect(await count()).toBe(3);
	expect(mail).toHaveBeenCalledTimes(3);
	// Someone else's report of it is another one.
	expect(await report(await person("Kim"), profile)).toBe(204);
	expect(await count()).toBe(4);
});

it("takes a new report of a person once we have looked at the last one", async () => {
	const { alex, sam, visit } = await shared();
	const profile = { reason: "spam", personId: sam.id };
	await report(alex, profile);
	await report(alex, visit);
	await handleAll();
	expect(await report(alex, profile)).toBe(204);
	// The visit has been hidden from them since.
	expect(await report(alex, visit)).toBe(204);
	expect(await count()).toBe(3);
});

it("reminds us of a report after two days, once a day, without what it says", async () => {
	const { alex, comment } = await shared();
	await report(alex, comment);
	mail.mockClear();
	await letPass(47);
	await check();
	expect(mail).not.toHaveBeenCalled();
	await letPass(2);
	await check();
	await check();
	expect(mail).toHaveBeenCalledOnce();
	const sent = mail.mock.calls[0]?.[0];
	expect(sent).toMatchObject({ to: "us@example.com", subject: "A report is still waiting" });
	for (const secret of ["Hi", "Sam", "Alex", "unkind"]) {
		expect(JSON.stringify(sent)).not.toContain(secret);
	}

	// Another one crosses the two days, on the same day.
	await report(alex, { reason: "spam", personId: comment.personId });
	await env.DB.prepare("UPDATE reports SET created_at = 1 WHERE entry_id IS NULL").run();
	mail.mockClear();
	await check();
	expect(mail).not.toHaveBeenCalled();
	await letPass(24);
	await check();
	expect(mail.mock.calls).toMatchObject([[{ subject: "2 reports are still waiting" }]]);

	await handleAll();
	await letPass(24);
	mail.mockClear();
	await check();
	expect(mail).not.toHaveBeenCalled();
});

it("tries again at the next check when the reminder couldn't be sent", async () => {
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	const { alex, visit } = await shared();
	await report(alex, visit);
	await letPass(50);
	mail.mockReset().mockRejectedValueOnce(new Error("no")).mockResolvedValue({ messageId: "m" });
	await check();
	await check();
	expect(mail).toHaveBeenCalledTimes(2);
});

/** A visit of Sam's with a photo, reported by Alex. */
async function reportedPhoto() {
	const { alex, sam, visit } = await shared();
	const body = {
		place: { name: "Tile Street" },
		dishes: ["Pie"],
		photos: ["p.jpg"],
		pricePence: 1850,
		people: ["Jo"],
		note: "Only mine",
		lists: [visit.listId],
	};
	const send = async (changedAt: number, sent: object | null) =>
		expect(
			await sam.status("POST", "/diary/changes", {
				changes: [{ id: "s", kind: "visit", changedAt, body: sent }],
			}),
		).toBe(204);
	await send(2, body);
	const original = `people/${sam.id}/visits/s/p.jpg`;
	await env.PHOTOS.put(original, "as it was");
	expect(await report(alex, visit)).toBe(204);
	const id = await env.DB.prepare("SELECT id FROM reports").first<string>("id");
	return { alex, sam, send, original, copy: `people/${sam.id}/reports/${id}/p.jpg` };
}
const kept = () => env.DB.prepare("SELECT kept FROM reports").first<string | null>("kept");
const textOf = async (key: string) => (await env.PHOTOS.get(key))?.text();

it("keeps the place, dishes and photos of a reported visit after its author deletes it", async () => {
	const { send, original, copy } = await reportedPhoto();
	await env.PHOTOS.put(original, "something harmless");
	await send(3, null);
	expect(await env.PHOTOS.head(original)).toBeNull();
	expect(await textOf(copy)).toBe("as it was");
	const text = (await kept()) ?? "";
	expect(JSON.parse(text)).toMatchObject({
		visit: { place: { name: "Tile Street" }, dishes: ["Pie"], photos: ["p.jpg"] },
		photos: ["p.jpg"],
	});
	// Only what others could see.
	for (const secret of ["1850", "Jo", "Only mine"]) {
		expect(text).not.toContain(secret);
	}
});

it("lets go of what it kept once we have looked, and not before", async () => {
	const { original, copy } = await reportedPhoto();
	await check();
	expect(await textOf(copy)).toBe("as it was");
	await handleAll();
	await check();
	expect(await env.PHOTOS.head(copy)).toBeNull();
	expect(await kept()).toBeNull();
	// The visit itself still has its photo.
	expect(await textOf(original)).toBe("as it was");
});

it("keeps nothing of someone who deletes their account", async () => {
	const { sam, copy } = await reportedPhoto();
	expect(await sam.status("POST", "/me/delete", {})).toBe(204);
	expect(await env.PHOTOS.head(copy)).toBeNull();
	expect(await count()).toBe(0);
});

it("keeps the photo of a reported person", async () => {
	const [alex, sam] = [await person("Alex"), await person("Sam")];
	await env.PHOTOS.put(`people/${sam.id}/old.jpg`, "face");
	await env.DB.prepare("UPDATE people SET photo = ? WHERE id = ?")
		.bind(`people/${sam.id}/old.jpg`, sam.id)
		.run();
	expect(await report(alex, { reason: "other", personId: sam.id })).toBe(204);
	expect(await sam.status("DELETE", "/me/photo")).toBe(200);
	const id = await env.DB.prepare("SELECT id FROM reports").first<string>("id");
	expect(await textOf(`people/${sam.id}/reports/${id}/face.jpg`)).toBe("face");
});

type Kept = { words: string | null; kept: string | null };
const lastReport = () =>
	env.DB.prepare("SELECT words, kept FROM reports ORDER BY rowid DESC LIMIT 1").first<Kept>();
const leave = (who: Person, list: string, person: Person) =>
	who.status("DELETE", `/lists/${list}/people/${person.id}`);

it.each([
	["left", ({ alex, list }) => leave(alex, list, alex)],
	["was removed", ({ alex, sam, list }) => leave(sam, list, alex)],
	["was blocked", ({ alex, sam }) => sam.status("PUT", `/blocks/${alex.id}`)],
	["blocked them", ({ alex, sam }) => alex.status("PUT", `/blocks/${sam.id}`)],
	[
		"can’t open it, because it is private now",
		({ sam, list }) => sam.status("PUT", `/lists/${list}`, { name: "Us", audience: "me" }),
	],
] satisfies Array<[string, (all: { alex: Person; sam: Person; list: string }) => Promise<number>]>)(
	"still takes reports from someone who %s",
	async (_, end) => {
		const { alex, sam, visit, comment } = await shared();
		expect(await end({ alex, sam, list: visit.listId })).toBe(204);
		expect(await alex.status("GET", `/lists/${visit.listId}/entries`)).toBe(404);
		expect(await report(alex, comment)).toBe(204);
		// What was said is still there, so the report has it.
		expect((await lastReport())?.words).toBe("Hi");
		expect(await report(alex, visit)).toBe(204);
		expect((await lastReport())?.kept).toContain("Place");
		expect(await report(alex, { reason: "unkind", personId: sam.id })).toBe(204);
		expect(await count()).toBe(3);
	},
);

it("takes a report after its author took it away, and copies nothing that is private again", async () => {
	const { alex, sam, visit, comment } = await shared();
	const body = { place: { name: "Place" }, note: "Rude", noteShared: true, photos: [], lists: [] };
	const changes = [{ id: "s", kind: "visit", changedAt: 2, body }];
	expect(await sam.status("POST", "/diary/changes", { changes })).toBe(204);
	expect(await report(alex, comment)).toBe(204);
	expect(await lastReport()).toEqual({ words: null, kept: null });
	expect(await report(alex, visit)).toBe(204);
	expect(await lastReport()).toEqual({ words: null, kept: '{"photos":[]}' });
});

it("answers the same whether the thing is there, belongs to someone else or never was", async () => {
	const { alex, sam, visit, comment } = await shared();
	const [eve, kim] = [await person("Eve"), await person("Kim")];
	const answers = [];
	for (const what of [
		comment,
		visit,
		{ ...comment, commentId: "nothing" },
		{ ...visit, entryId: "nothing" },
		{ ...visit, listId: "nothing" },
		{ ...comment, personId: kim.id },
	]) {
		const response = await eve.call("PUT", `/reports/${crypto.randomUUID()}`, what);
		answers.push([response.status, await response.text()]);
	}
	expect(answers).toEqual(answers.map(() => [204, ""]));
	// Nobody is blamed for words that aren't theirs.
	expect((await lastReport())?.words).toBeNull();
	// Only what can't be anyone else's is turned down.
	expect(await report(alex, { reason: "spam", personId: "nobody" })).toBe(404);
	expect(await report(sam, { reason: "spam", personId: sam.id })).toBe(404);
});

it("marks a child in danger as urgent, whatever was reported before", async () => {
	const { alex, sam, visit } = await shared();
	const profile = { reason: "spam", personId: sam.id };
	await report(alex, profile);
	await report(alex, visit);
	mail.mockClear();
	expect(await report(alex, { ...profile, reason: "child_in_danger" })).toBe(204);
	expect(await report(alex, { ...visit, reason: "child_in_danger" })).toBe(204);
	expect(await report(alex, { ...visit, reason: "child_in_danger" })).toBe(204);
	expect(mail).toHaveBeenCalledTimes(2);
	expect(mail.mock.calls[0]?.[0]).toMatchObject({ subject: "URGENT: a child may be in danger" });
	expect(await count()).toBe(4);
});

it("counts reports of a child in danger apart from the others", async () => {
	const alex = await person("Alex");
	const send = async (reason: string) =>
		report(alex, { reason, personId: (await person("Sam")).id });
	for (let sent = 0; sent < 10; sent += 1) {
		expect(await send("spam")).toBe(204);
	}
	expect(await send("other")).toBe(429);
	for (let sent = 0; sent < 10; sent += 1) {
		expect(await send("child_in_danger")).toBe(204);
	}
	expect(await send("child_in_danger")).toBe(429);
});

it("keeps what someone added, cut to size, and never emails it", async () => {
	const { alex, sam } = await shared();
	const details = ` He wrote to me 👋 ${"é".repeat(2000)}`;
	expect(await report(alex, { reason: "other", personId: sam.id, details })).toBe(204);
	const kept = await env.DB.prepare("SELECT details FROM reports").first<string>("details");
	expect(kept).toHaveLength(1000);
	expect(kept).toMatch(/^He wrote to me/);
	const email = JSON.stringify(mail.mock.calls);
	expect(email).toContain("They added something in their own words.");
	expect(email).not.toContain("He wrote");
	// Older apps send none.
	expect(await report(await person("Kim"), { reason: "spam", personId: sam.id })).toBe(204);
	expect(await count()).toBe(2);
});

it("takes a report of a list's name apart from its owner, and only from its owner", async () => {
	const { alex, sam, visit } = await shared();
	const list = { reason: "unkind", personId: sam.id, listId: visit.listId };
	expect(await report(alex, { reason: "unkind", personId: sam.id })).toBe(204);
	expect(await report(alex, list)).toBe(204);
	expect(await lastReport()).toEqual({ words: "Us", kept: null });
	expect(await report(alex, list)).toBe(204);
	expect(await count()).toBe(2);
	const other = await person("Kim");
	expect(await report(alex, { ...list, personId: other.id })).toBe(204);
	expect(await lastReport()).toEqual({ words: null, kept: null });
	// It says nothing about their photo, so that one doesn't wait.
	await env.DB.prepare("UPDATE people SET photo = 'x' WHERE id = ?").bind(sam.id).run();
	await report(await person("Eve"), list);
	const me = await (await sam.call("GET", "/me")).json<{ photoWaits: unknown }>();
	expect(me.photoWaits).toBeNull();
});
