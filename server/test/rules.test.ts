import { env } from "cloudflare:workers";
import { describe, expect, it } from "vite-plus/test";
import { rulesVersion } from "../src/rules-page.ts";
import { join, person, request } from "./people.ts";
import type { Person } from "./people.ts";

type Profile = { rules: { version: string; isNew: boolean } | null };
type Shown = { entries: Array<{ id: string; body: { score: number } }> };

/** What an app that can show the rules asks. The one in `people.ts` is from before there were any. */
const ask = (who: Person, method: string, path: string, body?: unknown) =>
	request(method, path, who.key, body, { "Can-Accept-Rules": "yes" });
const status = async (...asked: Parameters<typeof ask>) => (await ask(...asked)).status;
const refusal = async (...asked: Parameters<typeof ask>) => {
	const response = await ask(...asked);
	return [response.status, await response.json()];
};
const rulesFirst = [403, { error: "rules_first" }];
const accept = (who: Person, version: unknown = rulesVersion) =>
	ask(who, "POST", "/me/rules", { version });
const kept = (who: Person) =>
	env.DB.prepare("SELECT rules_version, rules_accepted_at FROM people WHERE id = ?")
		.bind(who.id)
		.first<{ rules_version: string | null; rules_accepted_at: number | null }>();
const rulesFor = async (who: Person) =>
	(await (await ask(who, "GET", "/me")).json<Profile>()).rules;

const visit = (id: string, lists: Array<string>, changedAt = 1, score = 8) => ({
	id,
	kind: "visit",
	changedAt,
	body: {
		place: { name: "Corner", kind: "Coffee", overtureId: id },
		visitedOn: "2026-12-20",
		score,
		dishes: [],
		photos: [],
		people: [],
		lists,
	},
});
const send = (who: Person, ...changes: Array<unknown>) =>
	status(who, "POST", "/diary/changes", { changes });
const inside = async (who: Person, list: string) =>
	(await (await ask(who, "GET", `/lists/${list}/entries`)).json<Shown>()).entries;
const outside = async (who: Person, list: string) =>
	(await (await ask(who, "GET", `/public/lists/${list}`)).json<Shown>()).entries;

it("shows the rules to anyone, and runs nothing", async () => {
	const response = await request("GET", "/terms");
	const html = await response.text();
	expect(response.status).toBe(200);
	expect(response.headers.get("Content-Type")).toMatch(/^text\/html/);
	expect(html).toContain("<h1>Terms and Conditions</h1>");
	expect(html).toContain("Last changed on 26 December 2026");
	expect(html).toContain('<a href="/help">');
	expect(html).toContain("mailto:tastediary@lucasgomes.dev");
	const nonce = /<style nonce="([\w-]{43})">/.exec(html)?.[1];
	expect(response.headers.get("Content-Security-Policy")).toBe(
		`default-src 'none'; style-src 'nonce-${nonce}'; ` +
			"base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
	);
	expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
	expect(html).not.toMatch(/<script|<link|\ssrc=/);
});

it.each([
	"We look at every report within 3 to 5 business days. We look first at reports that a child may be in danger.",
	"When you report something, we look at it within 3 to 5 business days, and then remove it or leave it.",
	"This includes supporting terrorism.",
	"Anything that encourages or teaches suicide, self-harm or an eating disorder,",
	"and report it to the National Crime Agency, as the law requires.",
	"A computer checks shared photos and profile photos for nudity before other people see them. If yours is hidden, you can ask us to look again.",
	"A new account’s photos wait three days before everyone can see them.",
	"you may have the right to take us to court for breaking our agreement with you.",
])("says: %s", async (sentence) => {
	const html = await (await request("GET", "/terms")).text();
	expect(html).toContain(sentence);
	expect(html).not.toContain("as soon as possible");
});

it("keeps when someone accepted, and which version, and nothing else", async () => {
	const alex = await person("Alex");
	expect(await kept(alex)).toEqual({ rules_version: null, rules_accepted_at: null });
	expect(await rulesFor(alex)).toEqual({ version: rulesVersion, isNew: false });
	const answer = await accept(alex);
	expect(answer.status).toBe(200);
	expect(await answer.json()).toMatchObject({ id: alex.id, name: "Alex", rules: null });
	const { rules_version, rules_accepted_at } = (await kept(alex)) ?? {};
	expect(rules_version).toBe(rulesVersion);
	expect(Math.abs((rules_accepted_at ?? 0) - Date.now() / 1000)).toBeLessThan(60);

	// A second try doesn't change when it was.
	await env.DB.prepare("UPDATE people SET rules_accepted_at = 5 WHERE id = ?").bind(alex.id).run();
	expect((await accept(alex)).status).toBe(200);
	expect((await kept(alex))?.rules_accepted_at).toBe(5);
});

it("takes only the rules as they are now, and asks again once they change", async () => {
	const alex = await person("Alex");
	for (const version of ["2020-01-01", undefined, 7]) {
		const answer = await ask(alex, "POST", "/me/rules", { version });
		expect([answer.status, await answer.json()]).toEqual([409, { error: "rules_changed" }]);
	}
	expect((await kept(alex))?.rules_version).toBeNull();
	expect((await request("POST", "/me/rules", undefined, { version: rulesVersion })).status).toBe(
		401,
	);

	await env.DB.prepare("UPDATE people SET rules_version = '2020-01-01' WHERE id = ?")
		.bind(alex.id)
		.run();
	expect(await rulesFor(alex)).toEqual({ version: rulesVersion, isNew: false });
	const path = `/lists/${crypto.randomUUID()}`;
	expect(await refusal(alex, "PUT", path, { name: "Us", audience: "public" })).toEqual(rulesFirst);
});

it("knows a new account from an older one that never chose a name", async () => {
	const alex = await person("Alex");
	await env.DB.prepare("UPDATE people SET name = NULL WHERE id = ?").bind(alex.id).run();
	expect((await rulesFor(alex))?.isNew).toBe(true);
	expect(await send(alex, visit("a", []))).toBe(204);
	expect((await rulesFor(alex))?.isNew).toBe(false);
});

it("lets nobody make a list public before they accept", async () => {
	const alex = await person("Alex");
	const path = `/lists/${crypto.randomUUID()}`;
	const save = (audience: string, name = "Us") => [alex, "PUT", path, { name, audience }] as const;
	expect(await refusal(...save("public"))).toEqual(rulesFirst);
	expect((await alex.read()).lists).toEqual([]);
	expect(await status(...save("people"))).toBe(204);
	expect(await refusal(...save("public"))).toEqual(rulesFirst);
	expect((await alex.read()).lists).toMatchObject([{ audience: "people" }]);
	await accept(alex);
	expect(await status(...save("public"))).toBe(204);
});

it("asks everyone again after a change, without closing their diary or their lists", async () => {
	const [alex, sam] = [await person("Alex"), await person("Sam")];
	const [open, ours] = [await alex.make("Open", "public"), await alex.make("Ours")];
	await join(sam, await alex.link(ours));
	await env.DB.prepare("UPDATE people SET rules_version = '2026-12-25'").run();
	// Someone who accepted the last ones is never new, so a no can't delete their account.
	expect(await rulesFor(alex)).toEqual({ version: rulesVersion, isNew: false });
	expect(await status(alex, "POST", "/me/refuse-rules", {})).toBe(409);
	expect(await send(alex, visit("a", [ours]))).toBe(204);
	expect((await ask(alex, "GET", "/diary/changes?since=0")).status).toBe(200);
	expect(await inside(sam, ours)).toMatchObject([{ id: "a" }]);
	// A version from before the screen can't ask, so it carries on in public too.
	expect(await alex.status("PUT", `/lists/${open}`, { name: "Open", audience: "public" })).toBe(
		204,
	);
	expect(await alex.status("POST", "/diary/changes", { changes: [visit("b", [open])] })).toBe(204);
	expect(await outside(sam, open)).toMatchObject([{ id: "b" }]);
});

const take = (who: Person, list: string, from: Person, id: string) =>
	status(who, "DELETE", `/lists/${list}/people/${from.id}/entries/${id}`);
/** Someone in their own public list and in Sam's, who has the new rules still to accept. */
const waiting = async () => {
	const [alex, sam] = [await person("Alex"), await person("Sam")];
	const [own, theirs] = [await alex.make("Own", "public"), await sam.make("Sam’s", "public")];
	await join(alex, await sam.link(theirs));
	return { alex, sam, own, theirs };
};
const idsIn = async (who: Person, list: string) => (await inside(who, list)).map(({ id }) => id);

describe("what was ticked for a public list before its author accepted", () => {
	it("goes in by itself once they do, and not before", async () => {
		const { alex, sam, own, theirs } = await waiting();
		const now = Date.now();
		expect(await send(alex, visit("a", [own, theirs], now), visit("b", [], now))).toBe(204);
		expect([await outside(sam, own), await inside(sam, theirs)]).toEqual([[], []]);
		expect((await accept(alex, "2020-01-01")).status).toBe(409);
		expect(await outside(sam, own)).toEqual([]);

		expect((await accept(alex)).status).toBe(200);
		expect(await outside(sam, own)).toMatchObject([{ id: "a" }]);
		expect(await idsIn(sam, theirs)).toEqual(["a"]);
		// Accepting twice changes nothing.
		expect((await accept(alex)).status).toBe(200);
		expect(await idsIn(sam, theirs)).toEqual(["a"]);
	});

	it("works for a list that was made private meanwhile", async () => {
		const { alex, own } = await waiting();
		await send(alex, visit("a", [own], Date.now()));
		expect(await status(alex, "PUT", `/lists/${own}`, { name: "Own", audience: "people" })).toBe(
			204,
		);
		await accept(alex);
		expect(await idsIn(alex, own)).toEqual(["a"]);
	});

	it("stays out if they unticked or deleted it", async () => {
		const { alex, own } = await waiting();
		const now = Date.now();
		await send(alex, visit("a", [own], now), visit("b", [own], now), visit("c", [own], now));
		await send(alex, visit("a", [], now + 1), { ...visit("b", [], now + 1), body: null });
		await accept(alex);
		expect(await idsIn(alex, own)).toEqual(["c"]);
	});

	it("stays out if it was taken out", async () => {
		const { alex, sam, theirs } = await waiting();
		const now = Date.now();
		await alex.status("POST", "/diary/changes", { changes: [visit("a", [theirs], now)] });
		expect(await take(sam, theirs, alex, "a")).toBe(204);
		await send(alex, visit("a", [theirs], now + 1), visit("b", [theirs], now + 1));
		await accept(alex);
		expect(await idsIn(sam, theirs)).toEqual(["b"]);
	});

	it("stays out of a list that is gone, that they left, or whose owner they blocked", async () => {
		const { alex, sam, own, theirs } = await waiting();
		const third = await sam.make("Third", "public");
		await join(alex, await sam.link(third));
		await send(alex, visit("a", [own, theirs, third], Date.now()));
		expect(await status(alex, "DELETE", `/lists/${own}`)).toBe(204);
		expect(await status(alex, "DELETE", `/lists/${third}/people/${alex.id}`)).toBe(204);
		expect(await status(alex, "PUT", `/blocks/${sam.id}`)).toBe(204);
		expect((await accept(alex)).status).toBe(200);
		const { results } = await env.DB.prepare("SELECT * FROM list_entries WHERE person_id = ?")
			.bind(alex.id)
			.all();
		expect(results).toEqual([]);
	});

	it("doesn't share again what someone had there before they left and came back", async () => {
		const { alex, sam, theirs } = await waiting();
		const before = Date.now() - 60_000;
		await send(alex, visit("a", [theirs], before));
		await status(alex, "DELETE", `/lists/${theirs}/people/${alex.id}`);
		await join(alex, await sam.link(theirs));
		await send(alex, visit("b", [theirs], Date.now()));
		await accept(alex);
		expect(await idsIn(sam, theirs)).toEqual(["b"]);
	});
});

it("leaves a list that was public already to its owner", async () => {
	const alex = await person("Alex");
	const path = `/lists/${await alex.make("Us", "public")}`;
	expect(await status(alex, "PUT", path, { name: "Ours", audience: "public" })).toBe(204);
	expect(await status(alex, "PUT", path, { name: "Ours", audience: "me" })).toBe(204);
});

it("lets nobody comment or react in public before they accept, in the list or not", async () => {
	const [alex, sam, eve] = [await person("Alex"), await person("Sam"), await person("Eve")];
	const list = await alex.make("Us", "public");
	await join(sam, await alex.link(list));
	await alex.status("POST", "/diary/changes", { changes: [visit("a", [list])] });
	const entry = `/lists/${list}/people/${alex.id}/entries/a`;
	for (const who of [sam, eve]) {
		const comment = `${entry}/comments/${crypto.randomUUID()}`;
		expect(await refusal(who, "PUT", comment, { words: "Hi" })).toEqual(rulesFirst);
		expect(await refusal(who, "PUT", `${entry}/reactions/yum`)).toEqual(rulesFirst);
		await accept(who);
		expect(await status(who, "PUT", comment, { words: "Hi" })).toBe(204);
		expect(await status(who, "PUT", `${entry}/reactions/yum`)).toBe(204);
	}
	// Someone who was blocked isn't told that the list is there.
	const mina = await person("Mina");
	await alex.status("PUT", `/blocks/${mina.id}`);
	expect(await status(mina, "PUT", `${entry}/reactions/yum`)).toBe(404);
});

it("lets people take back what they said without accepting", async () => {
	const [alex, eve] = [await person("Alex"), await person("Eve")];
	const list = await alex.make("Us", "public");
	await alex.status("POST", "/diary/changes", { changes: [visit("a", [list])] });
	const entry = `/lists/${list}/people/${alex.id}/entries/a`;
	await eve.status("PUT", `${entry}/reactions/yum`);
	await eve.status("PUT", `${entry}/comments/said-${eve.id}`, { words: "Hi" });
	expect(await status(eve, "DELETE", `${entry}/reactions/yum`)).toBe(204);
	expect(await status(eve, "DELETE", `/lists/${list}/comments/said-${eve.id}`)).toBe(204);
});

it("keeps the diary and private lists whole for someone who says no", async () => {
	const [alex, sam] = [await person("Alex"), await person("Sam")];
	const [open, ours] = [await alex.make("Open", "public"), await alex.make("Ours")];
	await join(sam, await alex.link(ours));
	expect(await send(alex, visit("a", [open, ours]))).toBe(204);
	expect(await inside(alex, open)).toEqual([]);
	expect(await inside(sam, ours)).toMatchObject([{ id: "a" }]);
	const { changes } = await (
		await ask(alex, "GET", "/diary/changes?since=0")
	).json<{ changes: Array<unknown> }>();
	expect(changes).toMatchObject([{ id: "a", body: { lists: [open, ours] } }]);
	const entry = `/lists/${ours}/people/${alex.id}/entries/a`;
	expect(await status(sam, "PUT", `${entry}/reactions/yum`)).toBe(204);

	await accept(alex);
	expect(await send(alex, visit("a", [open, ours], 2))).toBe(204);
	expect(await outside(sam, open)).toMatchObject([{ id: "a" }]);
});

it("still lets someone change or take out what they had in a public list", async () => {
	const alex = await person("Alex");
	const list = await alex.make("Us", "public");
	await alex.status("POST", "/diary/changes", { changes: [visit("a", [list])] });
	expect(await send(alex, visit("a", [list], 2, 3))).toBe(204);
	expect(await inside(alex, list)).toMatchObject([{ id: "a", body: { score: 3 } }]);
	expect(await send(alex, visit("a", [], 3))).toBe(204);
	expect(await inside(alex, list)).toEqual([]);
});

it("shows nobody's visits in someone else's public list before they accept", async () => {
	const [alex, sam] = [await person("Alex"), await person("Sam")];
	const list = await alex.make("Us", "public");
	const shownTo = async () =>
		(await (await ask(sam, "GET", "/lists")).json<{ lists: Array<{ shown: boolean | null }> }>())
			.lists[0]?.shown;
	const link = `/invitations/${await alex.link(list)}/join`;
	expect(await status(sam, "POST", link, { shown: true })).toBe(200);
	expect(await shownTo()).toBeNull();
	const shown = `/lists/${list}/shown`;
	expect(await refusal(sam, "PUT", shown, { shown: true })).toEqual(rulesFirst);
	expect(await status(sam, "PUT", shown, { shown: false })).toBe(204);
	await accept(sam);
	expect(await status(sam, "PUT", shown, { shown: true })).toBe(204);
	expect(await shownTo()).toBe(true);
});

it("changes nothing for versions of the app that can't show the rules", async () => {
	const [alex, eve] = [await person("Alex"), await person("Eve")];
	const list = await alex.make("Us", "public");
	const changes = [visit("a", [list])];
	expect(await alex.status("POST", "/diary/changes", { changes })).toBe(204);
	const entry = `/lists/${list}/people/${alex.id}/entries/a`;
	expect(await eve.status("PUT", `${entry}/reactions/yum`)).toBe(204);
	expect(await eve.status("PUT", `${entry}/comments/old-${eve.id}`, { words: "Hi" })).toBe(204);
	expect(await outside(eve, list)).toMatchObject([{ id: "a" }]);
});

it("still opens from its old address", async () => {
	const response = await request("GET", "/rules");
	expect(response.status).toBe(301);
	expect(response.headers.get("Location")).toBe("/terms");
});
