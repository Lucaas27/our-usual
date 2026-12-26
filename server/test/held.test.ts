import { createExecutionContext, createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vite-plus/test";
import { run } from "../safety/commands.ts";
import type { Step } from "../safety/commands.ts";
import app from "../src/index.ts";
import { join, mail, person, request, testEnv } from "./people.ts";

const aDay = 24 * 60 * 60;
const aYear = 365 * aDay;

beforeEach(async () => {
	mail.mockReset().mockResolvedValue({ messageId: "m" });
	await env.DB.batch(
		["reports", "held_reports"].map((table) => env.DB.prepare(`DELETE FROM ${table}`)),
	);
});

const check = () => app.scheduled(createScheduledController(), testEnv, createExecutionContext());
const textOf = async (key: string) => (await env.PHOTOS.get(key))?.text();
const count = (table: string) =>
	env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first<number>("n");
const under = async (prefix: string) =>
	(await env.PHOTOS.list({ prefix })).objects.map(({ key }) => key.slice(prefix.length));

const letPass = (seconds: number) =>
	env.DB.prepare(
		`UPDATE held_reports SET held_at = held_at - ?1, until = until - ?1, sent_at = sent_at - ?1`,
	)
		.bind(seconds)
		.run();

async function type(words: string) {
	const printed: Array<string> = [];
	const isDone = await run(words.split(" "), {
		query: async (_, steps: Array<Step>) =>
			(
				await env.DB.batch<Record<string, string | number | null>>(
					steps.map(({ sql, params = [] }) => env.DB.prepare(sql).bind(...params)),
				)
			).map((one) => one.results),
		ask: async () => "yes",
		print: (line) => printed.push(line),
	});
	return { isDone, text: printed.join("\n") };
}

type Json = string | number | boolean | null | Array<Json> | { [field: string]: Json };
type Held = { what: string; body: { list?: string; [field: string]: Json | undefined } };
async function held(id: string) {
	const { results } = await env.DB.prepare(
		"SELECT what, body FROM held_things WHERE report_id = ? ORDER BY rowid",
	)
		.bind(id)
		.all<{ what: string; body: string }>();
	return results.map(({ what, body }): Held => ({ what, body: JSON.parse(body) }));
}

/** Sam shares a visit with a photo, which Alex reports, and has done more before. */
async function reported(reason = "child_in_danger") {
	const [alex, sam] = [await person("Alex"), await person("Sam")];
	const [us, own] = [await sam.make("Us"), await sam.make("Mine", "me")];
	expect(await join(alex, await sam.link(us))).toBe(200);
	const now = Date.now();
	const visit = (id: string, lists: Array<string>, changedAt = now) => ({
		id,
		kind: "visit",
		changedAt,
		body: {
			place: { name: `Place ${id}`, kind: "Coffee" },
			dishes: ["Pie"],
			photos: [`${id}.jpg`],
			pricePence: 1850,
			people: ["Jo"],
			note: `Note ${id}`,
			noteShared: id === "bad",
			lists,
		},
	});
	const old = now - 30 * 24 * 60 * 60 * 1000;
	const changes = [
		visit("bad", [us]),
		visit("before", [us]),
		visit("private", [own]),
		visit("old", [us], old),
	];
	expect(await sam.status("POST", "/diary/changes", { changes })).toBe(204);
	await env.DB.prepare(
		"UPDATE list_entries SET added_at = added_at - 30 * 86400 WHERE entry_id = 'old'",
	).run();
	for (const { id } of changes) {
		await env.PHOTOS.put(`people/${sam.id}/visits/${id}/${id}.jpg`, `photo ${id}`);
	}
	await env.PHOTOS.put(`people/${sam.id}/face.jpg`, "face");
	await env.DB.batch([
		env.DB.prepare("UPDATE people SET photo = ? WHERE id = ?").bind(
			`people/${sam.id}/face.jpg`,
			sam.id,
		),
		env.DB.prepare(
			"INSERT INTO sign_ins (provider, subject, person_id) VALUES ('google', ?1, ?1)",
		).bind(sam.id),
		env.DB.prepare("UPDATE sessions SET model = 'iPhone 17' WHERE person_id = ?").bind(sam.id),
	]);
	const path = `/lists/${us}/people/${sam.id}/entries/before/comments/${crypto.randomUUID()}`;
	expect(await sam.status("PUT", path, { words: "Said before" })).toBe(204);
	// Make the reported visit the sharing event that bounds the two week window. The comment above
	// must then fall before that event even when this test crosses a second boundary.
	await env.DB.prepare(
		"UPDATE diary SET changed_at = (unixepoch() + 1) * 1000 WHERE person_id = ? AND id = 'bad'",
	)
		.bind(sam.id)
		.run();
	const id = crypto.randomUUID();
	const about = { personId: sam.id, listId: us, entryId: "bad" };
	expect(
		await alex.status("PUT", `/reports/${id}`, { ...about, reason, details: "Please look" }),
	).toBe(204);
	return { alex, sam, us, id, about };
}

it("holds a report, the account and the two weeks before, and nothing private", async () => {
	const { alex, sam, us, id } = await reported();
	await env.DB.prepare(
		`INSERT INTO photo_checks (person_id, visit_id, photo, state, said)
		VALUES (?, 'bad', 'bad.jpg', 'flagged', 'adult LIKELY')`,
	)
		.bind(sam.id)
		.run();
	const { isDone, text } = await type(`live hold ${id}`);
	expect(isDone).toBe(true);
	expect(text).toContain("Keeps this report for a year");
	const things = await held(id);
	const of = (what: string) => things.filter((one) => one.what === what).map(({ body }) => body);
	expect(of("report")).toMatchObject([
		{
			reason: "child_in_danger",
			details: "Please look",
			words: "Note bad",
			list: "Us",
			seen: { visit: { place: { name: "Place bad" } } },
		},
	]);
	expect(of("account")).toMatchObject([
		{ id: sam.id, name: "Sam", signIns: [{ provider: "google", code: sam.id }] },
	]);
	expect(of("device")).toMatchObject([{ model: "iPhone 17" }]);
	expect(of("list")).toMatchObject([{ id: us, name: "Us", isTheirs: true, people: [alex.id] }]);
	expect(of("shared").map((one) => one.id)).toEqual(["bad", "before"]);
	expect(of("shared")).toMatchObject([
		{ place: { name: "Place bad" }, dishes: ["Pie"], photos: ["bad.jpg"], note: "Note bad" },
		{ note: null, checks: {} },
	]);
	expect(of("shared")[0]?.checks).toEqual({ "bad.jpg": "flagged, adult LIKELY" });
	expect(of("comment")).toMatchObject([{ words: "Said before" }]);
	const all = JSON.stringify(things);
	for (const secret of ["1850", "Jo", "Note before", "private", "Place old", "Alex"]) {
		expect(all).not.toContain(secret);
	}
	expect((await type(`live hold ${id}`)).text).toBe("That report is held already.");
});

it("keeps it through a deleted account, even when nothing was copied yet", async () => {
	const { sam, id } = await reported();
	await type(`live hold ${id}`);
	const before = await held(id);
	expect(await under(`held/${id}/`)).toEqual([]);
	expect(await sam.status("POST", "/me/delete", {})).toBe(204);
	expect(await count("reports")).toBe(0);
	expect(await under(`people/${sam.id}/`)).toEqual([]);
	expect(await held(id)).toEqual(before);
	expect(await under(`held/${id}/`)).toEqual([
		"profile.jpg",
		"reported-bad.jpg",
		"shared-before-before.jpg",
	]);
	expect(await textOf(`held/${id}/reported-bad.jpg`)).toBe("photo bad");
	await check();
	expect(await under(`held/${id}/`)).toHaveLength(3);
	const { text } = await type(`live held ${id}`);
	expect(text).toContain("Said before");
	expect(text).toContain('photo: {"name":"reported-bad.jpg","state":"saved"}');
	expect((await type("live holds")).text).toContain(`About:  Sam, person ${sam.id}`);
});

it("keeps it when the report is closed, the visit is taken out and its photo deleted", async () => {
	const { sam, id, us } = await reported();
	await type(`live hold ${id}`);
	await type(`live ban ${sam.id}`);
	expect((await type(`live take-out ${id}`)).isDone).toBe(true);
	await env.DB.prepare("UPDATE lists SET name = 'Harmless' WHERE id = ?").bind(us).run();
	const changes = ["bad", "before"].map((one) => ({
		id: one,
		kind: "visit",
		changedAt: Date.now() + 1000,
		body: null,
	}));
	expect(await sam.status("POST", "/diary/changes", { changes })).toBe(204);
	await check();
	expect(await count("reports WHERE kept IS NOT NULL")).toBe(0);
	expect(await under(`people/${sam.id}/reports/`)).toEqual([]);
	expect(await textOf(`held/${id}/reported-bad.jpg`)).toBe("photo bad");
	expect(await textOf(`held/${id}/shared-before-before.jpg`)).toBe("photo before");
	expect((await held(id))[0]?.body.list).toBe("Us");
});

it("copies a photo before another takes its name, and someone's own before it changes", async () => {
	const { sam, id } = await reported();
	await type(`live hold ${id}`);
	const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 0xff, 0xd9]);
	expect(await sam.status("PUT", "/diary/visits/before/photos/before.jpg", jpeg)).toBe(204);
	expect(await textOf(`held/${id}/shared-before-before.jpg`)).toBe("photo before");
	expect(await sam.status("DELETE", "/me/photo")).toBe(200);
	expect(await textOf(`held/${id}/profile.jpg`)).toBe("face");
});

it("deletes nothing of an account while what is held can't be copied", async () => {
	const { sam, id } = await reported();
	await type(`live hold ${id}`);
	const broken = {
		...testEnv,
		PHOTOS: {
			get: async () => {
				throw new Error("no");
			},
		},
	};
	const response = await app.request(
		"/me/delete",
		{ method: "POST", headers: { Authorization: `Bearer ${sam.key}` }, body: "{}" },
		broken,
		createExecutionContext(),
	);
	expect(response.status).toBe(500);
	expect(await sam.status("GET", "/me")).toBe(200);
	expect(await textOf(`people/${sam.id}/visits/bad/bad.jpg`)).toBe("photo bad");
});

it("counts the year from when it was sent, and keeps only the reference for five", async () => {
	const { sam, id } = await reported();
	expect((await type(`live sent ${id} AB-1`)).text).toBe(
		"There is no such held report on the live server.",
	);
	await type(`live hold ${id}`);
	await check();
	await letPass(100 * aDay);
	expect((await type(`live sent ${id}`)).text).toContain("the reference on the receipt");
	expect((await type(`live sent ${id} AB-1`)).isDone).toBe(true);
	expect((await type(`live sent ${id} AB-12`)).text).toContain("The dates stay the same");
	expect((await type(`live release ${id}`)).text).toContain(
		"the law asks us to keep it for a year",
	);
	await letPass(aYear - aDay);
	await check();
	expect(await under(`held/${id}/`)).toHaveLength(3);
	await letPass(3 * aDay);
	await check();
	expect(await under(`held/${id}/`)).toEqual([]);
	expect([await count("held_things"), await count("held_files")]).toEqual([0, 0]);
	const left = await env.DB.prepare("SELECT * FROM held_reports").first();
	expect(left).toMatchObject({ id, reference: "AB-12", person_id: null });
	expect((await type("live holds")).text).toContain("Only its reference is left");
	expect(JSON.stringify(left)).not.toContain(sam.id);
	await letPass(4 * aYear - 7 * aDay);
	await check();
	expect(await count("held_reports")).toBe(1);
	await letPass(10 * aDay);
	await check();
	expect(await count("held_reports")).toBe(0);
});

it("lets go of a report that didn't have to be sent, or never was in a year", async () => {
	const [one, two] = [await reported(), await reported()];
	for (const { id } of [one, two]) {
		await type(`live hold ${id}`);
	}
	await check();
	expect((await type(`live release ${one.id}`)).isDone).toBe(true);
	await check();
	expect(await under(`held/${one.id}/`)).toEqual([]);
	expect(await count("held_reports")).toBe(1);
	await env.DB.prepare("UPDATE held_reports SET until = until - ?")
		.bind(aYear + aDay)
		.run();
	await check();
	expect(await under(`held/${two.id}/`)).toEqual([]);
	expect(await count("held_reports")).toBe(0);
	// Everything of theirs in the app is as it was.
	expect(await textOf(`people/${one.sam.id}/visits/bad/bad.jpg`)).toBe("photo bad");
});

it("holds what is still there of a report that was closed and cleared", async () => {
	const { sam, id } = await reported("other");
	await type(`live close ${id}`);
	await check();
	expect((await type(`live hold ${id}`)).text).toContain("The first copy of the visit is gone");
	await check();
	expect(await textOf(`held/${id}/reported-bad.jpg`)).toBe("photo bad");
	expect(await under(`people/${sam.id}/visits/bad/`)).toEqual(["bad.jpg"]);
});

it("holds a report of a comment, a person and a list's name", async () => {
	const { alex, sam, us } = await reported();
	const comment = await env.DB.prepare("SELECT id FROM list_comments WHERE author_id = ?")
		.bind(sam.id)
		.first<string>("id");
	for (const about of [
		{ personId: sam.id, listId: us, entryId: "before", commentId: comment },
		{ personId: sam.id },
		{ personId: sam.id, listId: us },
	]) {
		const id = crypto.randomUUID();
		const body = { ...about, reason: "child_in_danger" };
		expect(await alex.status("PUT", `/reports/${id}`, body)).toBe(204);
		expect((await type(`live hold ${id}`)).isDone).toBe(true);
		expect((await held(id))[0]?.what).toBe("report");
	}
	const words = await env.DB.prepare(
		"SELECT body ->> '$.words' AS words FROM held_things WHERE what = 'report' ORDER BY rowid",
	).all();
	expect(words.results).toEqual([{ words: "Said before" }, { words: "Sam" }, { words: "Us" }]);
});

it("never shows any of it in the app", async () => {
	const { alex, sam, id } = await reported();
	await type(`live hold ${id}`);
	await check();
	for (const who of [alex, sam]) {
		for (const path of [
			"/me",
			"/lists",
			"/diary/changes",
			`/reports/${id}`,
			`/held/${id}/profile.jpg`,
			`/diary/visits/..%2f..%2f..%2fheld%2f${id}/photos/profile.jpg`,
		]) {
			const text = await (await request("GET", path, who.key)).text();
			expect(text).not.toMatch(/held|reported|child_in_danger/);
		}
	}
});
