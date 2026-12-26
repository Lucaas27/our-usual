import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import { person } from "./people.ts";

// "Would I go back?" was answered in the app until dishes got ratings. 0026 deletes the answers.

const { DB, TEST_MIGRATIONS: all } = env;
const step = all.findIndex(({ name }) => name.startsWith("0026"));
/** Only what is used here, though every column is there. */
type Row = { person_id?: string; body?: string | null; entries?: number; bytes?: number };
const everything = async (table: string, order: string) =>
	(await DB.prepare(`SELECT * FROM ${table} ORDER BY ${order}`).all<Row>()).results;
const left = () =>
	DB.prepare(
		"SELECT count(*) AS n FROM diary WHERE json_type(body, '$.wouldGoBack') IS NOT NULL",
	).first<number>("n");

/** Takes the database back to how it is on the live server before 0026. */
async function before0026() {
	const { results } = await DB.prepare(
		`SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
			AND name NOT LIKE '\\_cf%' ESCAPE '\\' ORDER BY rowid DESC`,
	).all<{ name: string }>();
	await DB.batch(results.map(({ name }) => DB.prepare(`DROP TABLE "${name}"`)));
	await applyD1Migrations(DB, all.slice(0, step));
}

const add = (who: string, id: string, kind: string, body: object | null, seq: number) =>
	DB.prepare(
		"INSERT INTO diary (person_id, id, kind, body, changed_at, seq) VALUES (?, ?, ?, ?, ?, ?)",
	)
		.bind(who, id, kind, body && JSON.stringify(body), 1_700_000_000_000 + seq, seq)
		.run();

/** What a row says, but for the answer. */
const without = (text: unknown) => {
	if (typeof text !== "string") {
		return text;
	}
	const body: { wouldGoBack?: unknown } = JSON.parse(text);
	delete body.wouldGoBack;
	return JSON.stringify(body);
};

it("deletes only the answers: as many visits before as after, each the same but for that", async () => {
	expect(step).toBeGreaterThan(0);
	await before0026();
	await DB.prepare("INSERT INTO people (id) VALUES ('sam'), ('alex')").run();
	const visits = Array.from({ length: 40 }, (_, number) => ({
		place: { name: `Tile “Street” ${number}`, position: { latitude: 53.4807, longitude: -2 } },
		score: number % 2 ? 9 : 8.4,
		// Yes, no, no answer, and one that says nothing.
		...(number % 4 < 3 && { wouldGoBack: [true, false, null][number % 4] }),
		dishes: ["Crème brûlée 🍮", 'With "quotes"\n'],
		dishRatings: [{ dish: "Crème brûlée 🍮", rating: "loved" }],
		// The same words anywhere else are someone's own, or a later version's.
		note: 'Not "wouldGoBack":true',
		later: { wouldGoBack: true, size: 12_345_678_901_234, small: 1e-7 },
		photos: [`${number}.jpg`],
		lists: [],
	}));
	for (const [number, body] of visits.entries()) {
		await add(number < 30 ? "sam" : "alex", `v${number}`, "visit", body, number + 1);
	}
	await add("sam", "gone", "visit", null, 100);
	await add("sam", "place:x", "want", { place: { name: "X" }, wouldGoBack: true }, 101);
	// Copies of what was reported stay as they were, held or not.
	await DB.batch([
		DB.prepare(
			`INSERT INTO reports (id, reporter_id, reason, person_id, kept)
			VALUES ('r', 'alex', 'spam', 'sam', '{"visit":{"wouldGoBack":true}}')`,
		),
		DB.prepare(
			"INSERT INTO held_reports (id, person_id, shared_at, until) VALUES ('h', 'sam', 1, 2)",
		),
		DB.prepare(
			`INSERT INTO held_things (report_id, what, body)
			VALUES ('h', 'shared', '{"wouldGoBack":true}')`,
		),
	]);
	const copies = async () => [
		await everything("reports", "id"),
		await everything("held_things", "rowid"),
	];
	const [rows, reported] = [await everything("diary", "person_id, id"), await copies()];
	expect([rows.length, await left()]).toEqual([42, 31]);

	await applyD1Migrations(DB, all);

	expect(await left()).toBe(0);
	// Also when it changed and its number, so that no phone fetches it again and no later change loses.
	expect(await everything("diary", "person_id, id")).toEqual(
		rows.map((row) => ({ ...row, body: without(row.body) })),
	);
	expect(await copies()).toEqual(reported);
	const { results } = await DB.prepare(
		`SELECT person_id, count(body) AS entries, sum(200 + length(CAST(id AS BLOB))
			+ coalesce(length(CAST(body AS BLOB)), 0)) AS bytes FROM diary GROUP BY person_id`,
	).all();
	expect(
		(await everything("diary_totals", "person_id")).map(({ person_id, entries, bytes }) => ({
			person_id,
			entries,
			bytes,
		})),
	).toEqual(results);
});

it("drops an answer that an older app sends, in a new visit or a changed one, and nothing else", async () => {
	const sam = await person("Sam");
	const body = { score: 8, dishes: ["Pie"], dishRatings: [], photos: ["a.jpg"], note: "Hm" };
	const send = async (changedAt: number, more: object) => {
		const change = { id: "a", kind: "visit", changedAt, body: { ...body, ...more } };
		expect(await sam.status("POST", "/diary/changes", { changes: [change] })).toBe(204);
	};
	const mine = async () =>
		(await (await sam.call("GET", "/diary/changes")).json<{ changes: Array<object> }>()).changes;
	await send(1, { wouldGoBack: true });
	expect(await mine()).toEqual([{ id: "a", kind: "visit", changedAt: 1, body }]);
	await send(2, { wouldGoBack: false, score: 9 });
	expect(await mine()).toEqual([
		{ id: "a", kind: "visit", changedAt: 2, body: { ...body, score: 9 } },
	]);
	expect(await left()).toBe(0);
	const { entries, bytes } = (await DB.prepare(
		"SELECT entries, bytes FROM diary_totals WHERE person_id = ?",
	)
		.bind(sam.id)
		.first<{ entries: number; bytes: number }>())!;
	expect([entries, bytes]).toEqual([1, 201 + JSON.stringify({ ...body, score: 9 }).length]);
});
