import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import app from "../src/index.ts";
import { hashOf, newKey } from "../src/keys.ts";

/** Someone who is already signed in. */
async function person() {
	const id = crypto.randomUUID();
	const key = newKey();
	await env.DB.batch([
		env.DB.prepare("INSERT INTO people (id) VALUES (?)").bind(id),
		env.DB.prepare("INSERT INTO sessions (key_hash, person_id) VALUES (?, ?)").bind(
			await hashOf(key),
			id,
		),
	]);
	const call = (method: string, path: string, body?: unknown) =>
		app.request(
			`/diary${path}`,
			{
				method,
				headers: { Authorization: `Bearer ${key}` },
				body: ArrayBuffer.isView(body)
					? body
					: body === undefined
						? undefined
						: JSON.stringify(body),
			},
			env,
			createExecutionContext(),
		);
	return {
		id,
		call,
		send: async (...changes: Array<unknown>) =>
			(await call("POST", "/changes", { changes })).status,
		read: async (since = 0) => (await call("GET", `/changes?since=${since}`)).json<Answer>(),
		files: async () =>
			(await env.PHOTOS.list({ prefix: `people/${id}/` })).objects.map(({ key: name }) =>
				name.split("/").at(-1),
			),
	};
}
type Answer = {
	changes: Array<{ id: string; kind: string; changedAt: number; body: { score?: number } | null }>;
	next: number;
	more: boolean;
};

const visit = (id: string, changedAt: number, body: object | null = {}) => ({
	id,
	kind: "visit",
	changedAt,
	body: body && { score: 8, photos: [], ...body },
});
const jpeg = (byte: number) => new Uint8Array([0xff, 0xd8, 0xff, byte, 0xff, 0xd9]);

it("gives another phone only what it hasn't seen, oldest first", async () => {
	const sam = await person();
	expect(await sam.send(visit("a", 1), visit("b", 2, { note: "Window seat" }))).toBe(204);
	const first = await sam.read();
	expect(first.changes).toEqual([visit("a", 1), visit("b", 2, { note: "Window seat" })]);
	expect(await sam.read(first.next)).toEqual({ changes: [], next: first.next, more: false });

	await sam.send(visit("a", 3, { score: 5 }));
	expect((await sam.read(first.next)).changes).toEqual([visit("a", 3, { score: 5 })]);
});

it("keeps the latest change, whichever order they arrive in", async () => {
	const sam = await person();
	await sam.send(visit("a", 20, { score: 9 }));
	const late = await sam.call("POST", "/changes", {
		changes: [visit("a", 10, { score: 2 }), visit("b", 10)],
	});
	// It says what it has instead, and where a phone that has seen it would be.
	expect(late.status).toBe(200);
	expect(await late.json()).toEqual({ late: [{ id: "a", changedAt: 20, seq: 1 }] });
	expect((await sam.read()).changes).toEqual([visit("a", 20, { score: 9 }), visit("b", 10)]);
	// The same change again, because its answer was lost, isn't late.
	expect(await sam.send(visit("a", 20, { score: 9 }))).toBe(204);
});

it("doesn't let a phone whose clock is a year ahead win for a year", async () => {
	const sam = await person();
	const start = Date.now();
	const year = 365 * 24 * 60 * 60 * 1000;
	expect(await sam.send(visit("a", start + year, { score: 2 }))).toBe(204);
	const [kept] = (await sam.read()).changes;
	expect(kept?.body?.score).toBe(2);
	expect(kept?.changedAt).toBeGreaterThanOrEqual(start);
	expect(kept?.changedAt).toBeLessThanOrEqual(Date.now());
	// A normal change made after it wins.
	const next = Number(kept?.changedAt) + 1;
	expect(await sam.send(visit("a", next, { score: 9 }))).toBe(204);
	expect((await sam.read()).changes).toEqual([visit("a", next, { score: 9 })]);
	// The phone that is ahead still makes its own next change.
	expect(await sam.send(visit("a", start + year + 1, { score: 3 }))).toBe(204);
	expect((await sam.read()).changes[0]?.body?.score).toBe(3);
});

it("lets go of a time far ahead that was kept before", async () => {
	const sam = await person();
	const ahead = Date.now() + 365 * 24 * 60 * 60 * 1000;
	await sam.send(visit("a", 1));
	await env.DB.prepare("UPDATE diary SET changed_at = ? WHERE person_id = ?")
		.bind(ahead, sam.id)
		.run();
	// A phone that has seen it always gives its next change a later time.
	expect(await sam.send(visit("a", ahead + 1, { score: 9 }))).toBe(204);
	const [kept] = (await sam.read()).changes;
	expect(kept?.body?.score).toBe(9);
	expect(kept?.changedAt).toBeLessThanOrEqual(Date.now());
});

it("remembers what was deleted, so an older copy can't bring it back", async () => {
	const sam = await person();
	await sam.send(visit("a", 1));
	await sam.send(visit("a", 5, null));
	await sam.send(visit("a", 4));
	// Nor can a phone that changed it later without knowing.
	expect(await sam.send(visit("a", 9))).toBe(204);
	expect((await sam.read()).changes).toEqual([visit("a", 5, null)]);
});

it("sends a long diary in pages, without losing or repeating any", async () => {
	const sam = await person();
	const ids = Array.from({ length: 230 }, (_, index) => `visit-${index}`);
	for (let from = 0; from < ids.length; from += 50) {
		await sam.send(...ids.slice(from, from + 50).map((id) => visit(id, 1)));
	}
	const first = await sam.read();
	expect(first.more).toBe(true);
	const rest = await sam.read(first.next);
	expect(rest.more).toBe(false);
	expect([...first.changes, ...rest.changes].map(({ id }) => id)).toEqual(ids);
});

it("keeps each person's diary and photos to themselves", async () => {
	const sam = await person();
	const priya = await person();
	await sam.send(visit("same", 1, { photos: ["p.jpg"], note: "Private" }));
	await sam.call("PUT", "/visits/same/photos/p.jpg", jpeg(1));
	expect((await priya.read()).changes).toEqual([]);
	expect((await priya.call("GET", "/visits/same/photos/p.jpg")).status).toBe(404);

	await priya.send(visit("same", 9, null));
	expect((await sam.read()).changes[0]?.changedAt).toBe(1);
	expect(await sam.files()).toEqual(["p.jpg"]);
	expect((await app.request("/diary/changes", {}, env)).status).toBe(401);
	expect((await app.request("/diary/changes", { method: "POST" }, env)).status).toBe(401);
});

it("keeps a visit's photos only while the visit has them", async () => {
	const sam = await person();
	await sam.send(visit("a", 1, { photos: ["one.jpg", "two.jpg"] }));
	const early = await sam.call("GET", "/visits/a/photos/one.jpg");
	expect(await early.json()).toEqual({ error: "not_here_yet" });
	expect((await sam.call("PUT", "/visits/a/photos/one.jpg", jpeg(1))).status).toBe(204);
	expect((await sam.call("PUT", "/visits/a/photos/two.jpg", jpeg(2))).status).toBe(204);
	const photo = await sam.call("GET", "/visits/a/photos/two.jpg");
	expect(new Uint8Array(await photo.arrayBuffer())).toEqual(jpeg(2));
	expect(photo.headers.get("Cache-Control")).toBe("no-store");

	expect((await sam.call("PUT", "/visits/a/photos/other.jpg", jpeg(3))).status).toBe(404);
	const page = new TextEncoder().encode("<html>");
	expect((await sam.call("PUT", "/visits/a/photos/one.jpg", page)).status).toBe(400);

	await sam.send(visit("a", 2, { photos: ["two.jpg"] }));
	expect(await sam.files()).toEqual(["two.jpg"]);
	// This one is too old to count, so it mustn't remove anything.
	await sam.send(visit("a", 1, null));
	expect(await sam.files()).toEqual(["two.jpg"]);
	await sam.send(visit("a", 3, null));
	expect(await sam.files()).toEqual([]);
});

it("refuses changes it couldn't keep safely", async () => {
	const sam = await person();
	const bad = [
		visit("../people", 1),
		visit("a", -1),
		visit("a", 1.5),
		visit("a", 1, { photos: ["../x.jpg"] }),
		visit("a", 1, { photos: Array.from({ length: 7 }, () => "x.jpg") }),
		visit("a", 1, { note: "x".repeat(33 * 1024) }),
		{ ...visit("a", 1), kind: "list" },
		{ id: "a", kind: "visit", changedAt: 1 },
		"nonsense",
	];
	for (const change of bad) {
		expect(await sam.send(visit("good", 1), change)).toBe(400);
	}
	expect(await sam.send()).toBe(400);
	expect(await sam.send(...Array.from({ length: 51 }, (_, index) => visit(`v${index}`, 1)))).toBe(
		400,
	);
	expect((await sam.read()).changes).toEqual([]);
	expect((await sam.call("GET", "/changes?since=x")).status).toBe(400);
});

it("keeps places to try beside visits", async () => {
	const sam = await person();
	const want = { id: "name:the corner café", kind: "want", changedAt: 1, body: { note: "Buns" } };
	expect(await sam.send(want, visit("a", 1))).toBe(204);
	expect((await sam.read()).changes).toEqual([want, visit("a", 1)]);
	// Unlike a visit, it can be taken off and added again.
	await sam.send({ ...want, changedAt: 2, body: null });
	await sam.send({ ...want, changedAt: 3 });
	expect((await sam.read()).changes).toEqual([visit("a", 1), { ...want, changedAt: 3 }]);
});
