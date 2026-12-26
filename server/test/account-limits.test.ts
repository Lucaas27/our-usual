import { env } from "cloudflare:workers";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { person } from "./people.ts";
import type { Person } from "./people.ts";

afterEach(() => vi.restoreAllMocks());

const visit = (id: string, changedAt = 1, body: object | null = {}) => ({
	id,
	kind: "visit",
	changedAt,
	body: body && { score: 8, photos: [], ...body },
});
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 1, 0xff, 0xd9]);
const send = (who: Person, ...changes: Array<object>) =>
	who.call("POST", "/diary/changes", { changes });
const saved = async (who: Person) => {
	const answer = await who.call("GET", "/diary/changes?since=0");
	const { changes } = await answer.json<{ changes: Array<{ id: string; body: object | null }> }>();
	return changes.flatMap(({ id, body }) => (body ? [id] : [])).toSorted();
};
const totals = (who: Person) =>
	env.DB.prepare("SELECT entries, bytes, photos FROM diary_totals WHERE person_id = ?")
		.bind(who.id)
		.first<{ entries: number; bytes: number; photos: number }>();
/** As if there were that much in the account already. */
const pretend = (who: Person, set: string) =>
	env.DB.prepare(`UPDATE diary_totals SET ${set} WHERE person_id = ?`).bind(who.id).run();

it("counts what an account holds, through changes and deletions", async () => {
	const sam = await person("Sam");
	await send(sam, visit("a", 1, { photos: ["1.jpg", "2.jpg"] }), visit("b"));
	await sam.call("PUT", "/diary/visits/a/photos/1.jpg", jpeg);
	await sam.call("PUT", "/diary/visits/a/photos/1.jpg", jpeg);
	await sam.call("PUT", "/diary/visits/a/photos/2.jpg", jpeg);
	expect(await totals(sam)).toMatchObject({ entries: 2, photos: 2 });
	await send(sam, visit("a", 2, { photos: ["2.jpg"], note: "é" }));
	const [{ bytes } = { bytes: 0 }] = (
		await env.DB.prepare(
			`SELECT sum(200 + length(CAST(id AS BLOB)) + length(CAST(body AS BLOB))) AS bytes
			FROM diary WHERE person_id = ?`,
		)
			.bind(sam.id)
			.all<{ bytes: number }>()
	).results;
	expect(await totals(sam)).toEqual({ entries: 2, photos: 1, bytes });
	await send(sam, visit("a", 3, null), visit("b", 3, null));
	expect(await totals(sam)).toEqual({ entries: 0, photos: 0, bytes: 402 });
});

it("keeps what fits in a full account and names the rest", async () => {
	const sam = await person("Sam");
	await send(sam, visit("a"), visit("b"));
	await pretend(sam, "entries = 9999");
	const answer = await send(sam, visit("c"), visit("d"), visit("a", 2, { score: 3 }));
	expect(answer.status).toBe(413);
	expect(await answer.json()).toEqual({ error: "account_full", refused: ["d"] });
	expect(await saved(sam)).toEqual(["a", "b", "c"]);

	// Reading, changing and deleting still work, and deleting makes room.
	expect((await send(sam, visit("b", 2, { score: 1 }))).status).toBe(204);
	expect((await send(sam, visit("b", 3, null), visit("d"))).status).toBe(204);
	expect(await saved(sam)).toEqual(["a", "c", "d"]);
	// Neither is refused: one came too late, and the other is about something deleted.
	const late = await send(sam, visit("a", 1), visit("b", 9), visit("never", 1, null));
	expect(late.status).toBe(200);
	expect(await late.json()).toEqual({ late: [expect.objectContaining({ id: "a", changedAt: 2 })] });
});

it("limits all the text together, but always lets it get shorter", async () => {
	const sam = await person("Sam");
	await send(sam, visit("a", 1, { note: "x".repeat(100) }));
	await pretend(sam, `bytes = ${20 * 1024 * 1024}`);
	expect((await send(sam, visit("b"))).status).toBe(413);
	expect((await send(sam, visit("a", 2, { note: "x".repeat(101) }))).status).toBe(413);
	expect((await send(sam, visit("a", 3, { note: "x".repeat(99) }))).status).toBe(204);
	expect((await send(sam, visit("a", 4, null))).status).toBe(204);
	expect(await saved(sam)).toEqual([]);
});

it("still saves the visit when there is no room for its photo", async () => {
	const sam = await person("Sam");
	await send(sam, visit("a", 1, { photos: ["1.jpg"] }));
	await sam.call("PUT", "/diary/visits/a/photos/1.jpg", jpeg);
	await pretend(sam, "photos = 5000");
	expect((await send(sam, visit("b", 1, { photos: ["2.jpg"] }))).status).toBe(204);
	const answer = await sam.call("PUT", "/diary/visits/b/photos/2.jpg", jpeg);
	expect(answer.status).toBe(413);
	expect(await answer.json()).toEqual({ error: "account_full" });
	// One that is there already can be sent again.
	expect(await sam.status("PUT", "/diary/visits/a/photos/1.jpg", jpeg)).toBe(204);
	await send(sam, visit("a", 2, null));
	expect(await sam.status("PUT", "/diary/visits/b/photos/2.jpg", jpeg)).toBe(204);
});

it("doesn't let one account use up the day's writes", async () => {
	const sam = await person("Sam");
	await send(sam, visit("a"));
	const { written } = (await env.DB.prepare("SELECT written FROM diary_totals WHERE person_id = ?")
		.bind(sam.id)
		.first<{ written: number }>()) ?? { written: 0 };
	expect(written).toBeGreaterThan(1);
	await pretend(sam, "written = 25000");
	expect((await send(sam, visit("b"))).status).toBe(429);
	expect(await saved(sam)).toEqual(["a"]);
	await pretend(sam, "written_on = written_on - 1");
	expect((await send(sam, visit("b"))).status).toBe(204);
});

it("limits how often one account can save", async () => {
	const sam = await person("Sam");
	await send(sam, visit("a", 1, { photos: ["1.jpg"] }));
	vi.spyOn(env.CHANGE_LIMIT, "limit").mockResolvedValue({ success: false });
	vi.spyOn(env.PHOTO_LIMIT, "limit").mockResolvedValue({ success: false });
	expect((await send(sam, visit("b"))).status).toBe(429);
	expect(await sam.status("PUT", "/diary/visits/a/photos/1.jpg", jpeg)).toBe(429);
	expect(await saved(sam)).toEqual(["a"]);
});

it("files at most 500 of one person's visits in a list", async () => {
	const sam = await person("Sam");
	const list = await sam.make();
	const ids = Array.from({ length: 510 }, (_, index) => `v${String(index).padStart(3, "0")}`);
	const inIt = async () =>
		(
			await env.DB.prepare("SELECT count(*) AS count FROM list_entries WHERE list_id = ?")
				.bind(list)
				.first<{ count: number }>()
		)?.count;
	for (let from = 0; from < ids.length; from += 50) {
		const some = ids.slice(from, from + 50).map((id) => visit(id, 1, { lists: [list] }));
		expect((await send(sam, ...some)).status).toBe(204);
	}
	expect(await inIt()).toBe(500);
	// Changing one that is in keeps it in, and taking one out makes room.
	await send(sam, visit("v000", 2, { lists: [list], score: 2 }));
	expect(await inIt()).toBe(500);
	await send(sam, visit("v000", 3, { lists: [] }), visit("v509", 3, { lists: [list] }));
	expect(await inIt()).toBe(500);
});
