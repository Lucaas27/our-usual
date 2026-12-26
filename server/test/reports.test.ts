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

/** Someone who shares a list with this person. */
async function knowing(who: Person) {
	const other = await person("Kim");
	const code = await who.link(await who.make());
	expect(await other.status("POST", `/invitations/${code}/join`)).toBe(200);
	return other;
}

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
	expect(await report(await knowing(sam), profile)).toBe(204);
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
	const sam = await person("Sam");
	const alex = await knowing(sam);
	await env.PHOTOS.put(`people/${sam.id}/old.jpg`, "face");
	await env.DB.prepare("UPDATE people SET photo = ? WHERE id = ?")
		.bind(`people/${sam.id}/old.jpg`, sam.id)
		.run();
	expect(await report(alex, { reason: "other", personId: sam.id })).toBe(204);
	expect(await sam.status("DELETE", "/me/photo")).toBe(200);
	const id = await env.DB.prepare("SELECT id FROM reports").first<string>("id");
	expect(await textOf(`people/${sam.id}/reports/${id}/face.jpg`)).toBe("face");
});

it("takes a report only of what someone can still see", async () => {
	const { alex, sam, visit, comment } = await shared();
	const profile = { reason: "spam", personId: sam.id };
	const eve = await person("Eve");
	const list = visit.listId;
	const change = async (audience: string) =>
		expect(await sam.status("PUT", `/lists/${list}`, { name: "Us", audience })).toBe(204);
	const all = async (who: Person) =>
		Promise.all([comment, visit, profile].map((what) => report(who, what)));
	expect(await all(eve)).toEqual([404, 404, 404]);
	expect(await count()).toBe(0);

	// Alex has left, so knowing the IDs isn't enough.
	expect(await alex.status("DELETE", `/lists/${list}/people/${alex.id}`)).toBe(204);
	expect(await all(alex)).toEqual([404, 404, 404]);

	// What was said before the list was public stays between those in it.
	await change("public");
	expect(await report(eve, comment)).toBe(404);
	const said = crypto.randomUUID();
	const path = `/lists/${list}/people/${sam.id}/entries/s/comments/${said}`;
	expect(await sam.status("PUT", path, { words: "Hello" })).toBe(204);
	expect(await report(eve, { ...comment, commentId: said })).toBe(204);
	expect(await report(eve, profile)).toBe(204);
	expect(await report(eve, visit)).toBe(204);
	expect(await count()).toBe(3);
	// Someone who only says something in it can be reported too.
	const kim = await person("Kim");
	const kims = crypto.randomUUID();
	expect(await kim.status("PUT", path.replace(said, kims), { words: "Rude" })).toBe(204);
	const byKim = { ...comment, personId: kim.id, commentId: kims };
	expect(await report(alex, { reason: "unkind", personId: kim.id })).toBe(204);
	expect(await report(alex, byKim)).toBe(204);
	await change("people");
	expect(await report(sam, byKim)).toBe(404);
	expect(await report(sam, { reason: "unkind", personId: kim.id })).toBe(404);
});

it("takes a report of whoever sent an invitation", async () => {
	const sam = await person("Sam");
	const alex = await knowing(sam);
	const [first] = (await alex.read()).lists;
	const list = await sam.make("Again");
	expect(await sam.status("PUT", `/lists/${list}/people/${alex.id}`)).toBe(204);
	expect(await alex.status("DELETE", `/lists/${first?.id}/people/${alex.id}`)).toBe(204);
	expect(await report(alex, { reason: "spam", personId: sam.id })).toBe(204);
});
