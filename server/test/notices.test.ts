import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { join, person } from "./people.ts";
import type { Person } from "./people.ts";

type Sent = {
	aps: { alert: { title: string; body: string }; sound?: string };
	body: { kind: string; list: string; isPublic?: boolean };
};
let sent: Array<{ to: string; notice: Sent; headers: Headers }> = [];
let refusal: { status: number; reason: string } | undefined;

beforeEach(() => {
	sent = [];
	refusal = undefined;
	vi.spyOn(globalThis, "fetch").mockImplementation(async (address, init) => {
		const request = new Request(address, init);
		expect(request.url).toMatch(/^https:\/\/api\.push\.apple\.com\/3\/device\//);
		sent.push({
			to: request.url.split("/").at(-1) ?? "",
			notice: await request.json<Sent>(),
			headers: request.headers,
		});
		return refusal
			? Response.json({ reason: refusal.reason }, { status: refusal.status })
			: new Response(null, { status: 200 });
	});
});
afterEach(() => {
	vi.restoreAllMocks();
});

const all = { invitations: true, comments: true, reactions: true };
const newToken = () => (crypto.randomUUID() + crypto.randomUUID()).replaceAll("-", "");
async function withPhone(name: string, wanted: Partial<typeof all> = all) {
	const who = await person(name);
	const token = newToken();
	expect(await who.status("PUT", "/me/device", { token, ...wanted })).toBe(204);
	return { ...who, token };
}
const hasDevice = async (token: string) =>
	(await env.DB.prepare("SELECT 1 FROM devices WHERE token = ?").bind(token).first()) !== null;
const heard = () => sent.map(({ to, notice }) => [to, notice.aps.alert.body]);

/** A visit that `who` puts in the list. Gives the path to it there. */
async function visitIn(list: string, who: Person) {
	const entry = crypto.randomUUID();
	const body = { score: 8, photos: [], lists: [list] };
	const changes = [{ id: entry, kind: "visit", changedAt: 1, body }];
	expect(await who.status("POST", "/diary/changes", { changes })).toBe(204);
	return `/lists/${list}/people/${who.id}/entries/${entry}`;
}
const say = (who: Person, visit: string, words = "Lovely") =>
	who.status("PUT", `${visit}/comments/${crypto.randomUUID()}`, { words });

it("tells whoever's visit it is about a comment, but not what was said", async () => {
	const [alex, sam] = [await withPhone("Alex"), await withPhone("Sam")];
	const list = await alex.make("Weekend coffee");
	await join(sam, await alex.link(list));
	const visit = await visitIn(list, alex);
	expect(await say(sam, visit, "A secret")).toBe(204);
	expect(heard()).toEqual([[alex.token, "Sam commented on your visit"]]);
	expect(sent[0]?.notice.aps.alert.title).toBe("Weekend coffee");
	expect(sent[0]?.notice.body).toMatchObject({ kind: "comments", list, isPublic: false });
	expect(sent[0]?.headers.get("apns-topic")).toBe("com.tastediary.app");
	expect(JSON.stringify(sent)).not.toContain("secret");
	// Nobody hears about their own.
	sent = [];
	await say(alex, visit);
	expect(heard()).toEqual([[sam.token, "Alex commented after you"]]);
});

it("sends only the kinds a phone wants, and none after signing out", async () => {
	const alex = await withPhone("Alex", { reactions: true });
	const sam = await person("Sam");
	const list = await alex.make();
	await join(sam, await alex.link(list));
	const visit = await visitIn(list, alex);
	await say(sam, visit);
	expect(sent).toEqual([]);
	expect(await sam.status("PUT", `${visit}/reactions/yum`)).toBe(204);
	expect(await sam.status("PUT", `${visit}/reactions/yum`)).toBe(204);
	expect(heard()).toEqual([[alex.token, "Sam reacted to your visit"]]);
	expect(await alex.status("POST", "/sign-out")).toBe(204);
	expect(await hasDevice(alex.token)).toBe(false);
	await sam.status("PUT", `${visit}/reactions/fire`);
	expect(sent).toHaveLength(1);
});

it("sends nothing from a list that someone can't open while it is private", async () => {
	const [alex, sam] = [await person("Alex"), await withPhone("Sam")];
	const list = await alex.make();
	await join(sam, await alex.link(list));
	const visit = await visitIn(list, sam);
	const change = (audience: string) =>
		alex.status("PUT", `/lists/${list}`, { name: "Us", audience });
	await change("me");
	await alex.status("PUT", `${visit}/reactions/yum`);
	await say(alex, visit);
	expect(sent).toEqual([]);
	await change("people");
	expect(await alex.status("PUT", `${visit}/reactions/yum`)).toBe(204);
	expect(heard()).toEqual([[sam.token, "Alex reacted to your visit"]]);
});

it("tells someone once that they were invited", async () => {
	const [alex, sam] = [await person("Alex"), await withPhone("Sam")];
	await join(sam, await alex.link(await alex.make()));
	const list = await alex.make("Pubs");
	const ask = () => alex.status("PUT", `/lists/${list}/people/${sam.id}`);
	expect(await ask()).toBe(204);
	expect(await ask()).toBe(204);
	expect(heard()).toEqual([[sam.token, "Alex invited you to this list"]]);
	expect(sent[0]?.notice.body).toEqual({ kind: "invitations", list });
});

it("says nothing to people who can't see the comment", async () => {
	const alex = await withPhone("Alex");
	const [sam, jo, kim] = [await withPhone("Sam"), await withPhone("Jo"), await withPhone("Kim")];
	const list = await alex.make("Best shi" + "t", "public");
	await join(sam, await alex.link(list));
	const visit = await visitIn(list, alex);
	for (const who of [sam, jo, kim]) {
		expect(await say(who, visit)).toBe(204);
	}
	expect(await jo.status("PUT", `/blocks/${kim.id}`)).toBe(204);
	sent = [];
	// Jo blocked Kim. Sam and Alex didn't, and are in the list.
	await say(kim, visit);
	expect(
		heard()
			.map(([to]) => to)
			.toSorted(),
	).toEqual([alex.token, sam.token].toSorted());
	expect(sent[0]?.notice.aps.alert.title).toBe("Best shi*");
	// Sam hasn't agreed to be shown to everyone, so those outside the list hear nothing.
	sent = [];
	await say(sam, visit);
	expect(heard().map(([to]) => to)).toEqual([alex.token]);
	// Someone outside does hear what everyone can read, and opens it from the public lists.
	sent = [];
	await say(alex, visit);
	const toJo = sent.find(({ to }) => to === jo.token);
	expect(toJo?.notice.body).toMatchObject({ isPublic: true });
	// Once the list is private again, those outside hear nothing more.
	await alex.status("PUT", `/lists/${list}`, { name: "Ours", audience: "people" });
	sent = [];
	await say(alex, visit);
	expect(heard().map(([to]) => to)).toEqual([sam.token]);
});

it("forgets a phone that Apple says is gone, and keeps it after any other problem", async () => {
	const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
	const [alex, sam] = [await withPhone("Alex"), await person("Sam")];
	const list = await alex.make();
	await join(sam, await alex.link(list));
	const visit = await visitIn(list, alex);
	refusal = { status: 500, reason: "InternalServerError" };
	expect(await say(sam, visit)).toBe(204);
	expect(await hasDevice(alex.token)).toBe(true);
	expect(log.mock.calls).toEqual([
		["A notification wasn’t sent: Apple refused a notification: InternalServerError"],
	]);
	refusal = { status: 410, reason: "Unregistered" };
	expect(await say(sam, visit)).toBe(204);
	expect(await hasDevice(alex.token)).toBe(false);
});

it("moves a phone to whoever signed in on it last, and forgets one that wants nothing", async () => {
	const [alex, sam] = [await withPhone("Alex"), await person("Sam")];
	const { token } = alex;
	expect(await sam.status("PUT", "/me/device", { token, comments: true })).toBe(204);
	const { results } = await env.DB.prepare(
		`SELECT person_id FROM devices JOIN sessions USING (key_hash) WHERE token = ?`,
	)
		.bind(token)
		.all();
	expect(results).toEqual([{ person_id: sam.id }]);
	expect(await sam.status("PUT", "/me/device", { token })).toBe(204);
	expect(await hasDevice(token)).toBe(false);
	for (const wrong of [undefined, "abc", `${token}/../x`]) {
		expect(await sam.status("PUT", "/me/device", { token: wrong, ...all })).toBe(400);
	}
});

it("doesn't let one person make a phone buzz all day", async () => {
	const [alex, sam] = [await withPhone("Alex"), await person("Sam")];
	const list = await alex.make();
	await join(sam, await alex.link(list));
	const visit = await visitIn(list, alex);
	for (let n = 0; n < 7; n += 1) {
		await sam.status("PUT", `${visit}/reactions/yum`);
		await sam.status("DELETE", `${visit}/reactions/yum`);
	}
	expect(sent).toHaveLength(5);
});
