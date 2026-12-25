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
