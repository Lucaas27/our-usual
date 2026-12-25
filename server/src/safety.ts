import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { mailProblem, mailUs } from "./mail.ts";
import { noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

// Blocking and reporting. Everything that shows one person something of another's must use the rules
// here, in lists for chosen people and in public ones alike.

const mostReportsADay = 50;
const reasons = new Set(["unkind", "sexual_or_violent", "spam", "other"]);

/** Whether one of these two has blocked the other. */
export const areApart = (one: string, other: string) => `EXISTS (SELECT 1 FROM blocks
	WHERE (blocks.person_id = ${one} AND blocks.blocked_id = ${other})
		OR (blocks.person_id = ${other} AND blocks.blocked_id = ${one}))`;

/** Whether the visit in `entry` is one that person ?1 would rather not see, or may not. */
export const isKeptAway = `(${areApart("?1", "entry.person_id")} OR EXISTS (SELECT 1 FROM reports
	WHERE reports.reporter_id = ?1 AND reports.person_id = entry.person_id
		AND reports.entry_id = entry.entry_id AND reports.comment_id IS NULL))`;

/** Whether person ?1 reported the comment in `talk`. */
export const isReported = `EXISTS (SELECT 1 FROM reports
	WHERE reports.reporter_id = ?1 AND reports.comment_id = talk.id)`;

export const safety = new Hono<SignedIn>();
safety.use(noStore);
safety.use("/blocks/*", signedIn);
safety.use("/reports/*", signedIn);

/** The people this person blocked, the latest first. */
safety.get("/blocks", async (c) => {
	const { results } = await c.env.DB.prepare(
		`SELECT people.id, people.name FROM blocks JOIN people ON people.id = blocked_id
		WHERE person_id = ? ORDER BY blocks.created_at DESC, people.id`,
	)
		.bind(c.get("personId"))
		.all<{ id: string; name: string | null }>();
	return c.json({ people: results });
});

/** Rows of person ?2 in a list of person ?1, and the other way round. */
const inEachOthers = (who: string) => `(${who} = ?2 AND list_id IN (
		SELECT id FROM lists WHERE owner_id = ?1))
	OR (${who} = ?1 AND list_id IN (SELECT id FROM lists WHERE owner_id = ?2))`;

/** They also leave each other's lists, with everything they put or said there. */
safety.put("/blocks/:person", async (c) => {
	const [me, other] = [c.get("personId"), c.req.param("person")];
	const isThere =
		me !== other &&
		(await c.env.DB.prepare("SELECT 1 FROM people WHERE id = ?").bind(other).first());
	if (!isThere) {
		return c.json({ error: "no_person" }, 404);
	}
	await c.env.DB.batch(
		[
			"INSERT INTO blocks (person_id, blocked_id) VALUES (?1, ?2) ON CONFLICT DO NOTHING",
			`DELETE FROM list_people WHERE ${inEachOthers("person_id")}`,
			`DELETE FROM list_entries WHERE taken_out = 0 AND (${inEachOthers("person_id")})`,
			`DELETE FROM list_comments WHERE ${inEachOthers("author_id")}`,
			`DELETE FROM list_reactions WHERE ${inEachOthers("author_id")}`,
		].map((step) => c.env.DB.prepare(step).bind(me, other)),
	);
	return c.body(null, 204);
});

/** Nobody goes back into a list by this. They have to be invited again. */
safety.delete("/blocks/:person", async (c) => {
	await c.env.DB.prepare("DELETE FROM blocks WHERE person_id = ? AND blocked_id = ?")
		.bind(c.get("personId"), c.req.param("person"))
		.run();
	return c.body(null, 204);
});

/**
 * Reports a comment, a visit or a person. `docs/safety.md` says how we look at them. The words are
 * copied from what the server has, so that nobody can report something that wasn't said.
 */
safety.put("/reports/:report", bodyLimit({ maxSize: 4 * 1024 }), async (c) => {
	const id = c.req.param("report");
	const sent = reportFrom(await c.req.json().catch(() => undefined));
	if (!sent || !/^[\w-]{1,100}$/.test(id)) {
		return c.json({ error: "invalid_report" }, 400);
	}
	const { reason, personId, listId, entryId, commentId } = sent;
	const me = c.get("personId");
	const today = await c.env.DB.prepare(
		`SELECT count(*) AS sent FROM reports WHERE reporter_id = ? AND id <> ?
			AND created_at > unixepoch() - 24 * 60 * 60`,
	)
		.bind(me, id)
		.first<number>("sent");
	if ((today ?? 0) >= mostReportsADay) {
		return c.json({ error: "too_many_tries" }, 429);
	}
	const what = commentId
		? `SELECT words FROM list_comments WHERE id = ?7 AND author_id = ?4 AND list_id = ?5
			AND entry_id = ?6`
		: entryId
			? `SELECT iif(diary.body ->> '$.noteShared', diary.body ->> '$.note', NULL) AS words
				FROM list_entries JOIN diary USING (person_id) WHERE diary.id = entry_id
				AND person_id = ?4 AND list_id = ?5 AND entry_id = ?6 AND ?7 IS NULL`
			: `SELECT name AS words FROM people WHERE id = ?4 AND ?5 IS NULL AND ?6 IS NULL
				AND ?7 IS NULL`;
	const bound = [id, me, reason, personId, listId ?? null, entryId ?? null, commentId ?? null];
	const [found] = await c.env.DB.batch([
		c.env.DB.prepare(
			`INSERT INTO reports (id, reporter_id, reason, person_id, list_id, entry_id, comment_id, words)
			SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, found.words FROM (${what}) AS found WHERE ?4 <> ?2
			ON CONFLICT (id) DO NOTHING`,
		).bind(...bound),
	]);
	if (found?.meta.changes) {
		// The report is safe by now, so this mustn't look as if it had failed.
		await mailUs(c.env, {
			subject: "Something was reported",
			text: `The reason given is "${reason}". Please look within a day. docs/safety.md says how.

Report ${id}`,
		}).catch((error: unknown) => console.error(mailProblem(error)));
		return c.body(null, 204);
	}
	// The first try may have arrived without the phone hearing back.
	const isThere = await c.env.DB.prepare("SELECT 1 FROM reports WHERE id = ? AND reporter_id = ?")
		.bind(id, me)
		.first();
	return isThere ? c.body(null, 204) : c.json({ error: "nothing_there" }, 404);
});

type SentReport = {
	reason?: unknown;
	personId?: unknown;
	listId?: unknown;
	entryId?: unknown;
	commentId?: unknown;
};

function reportFrom(sent: unknown) {
	const { reason, personId, listId, entryId, commentId }: SentReport =
		typeof sent === "object" && sent !== null ? { ...sent } : {};
	if (
		typeof reason !== "string" ||
		!reasons.has(reason) ||
		typeof personId !== "string" ||
		!(isIdOrNone(listId) && isIdOrNone(entryId) && isIdOrNone(commentId))
	) {
		return undefined;
	}
	return { reason, personId, listId, entryId, commentId };
}

const isIdOrNone = (value: unknown): value is string | undefined =>
	value === undefined || (typeof value === "string" && value.length <= 100);
