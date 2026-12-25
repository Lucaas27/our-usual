import { Hono } from "hono";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { mailProblem, mailUs } from "./mail.ts";
import { noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

// Reporting, and making sure that someone looks. `docs/safety.md` says how we do that.

const mostReportsADay = 10;
const reasons = new Set(["unkind", "sexual_or_violent", "spam", "other"]);

const anHour = 60 * 60;
/** The app promises three days. This leaves one of them to act. */
const waitsTooLong = 48 * anHour;
/** A little less than a day, because the check never runs at quite the same second. */
const betweenReminders = 20 * anHour;

export const reports = new Hono<SignedIn>();
reports.use("/reports/*", noStore, signedIn);

/**
 * Whether person ?2 told us of this already. A visit or comment stays hidden from whoever reported
 * it, so once is enough. A person can do something new after we looked.
 */
const isKnown = `EXISTS (SELECT 1 FROM reports AS known WHERE known.reporter_id = ?2
	AND known.person_id = ?4 AND known.entry_id IS ?6 AND known.comment_id IS ?7
	AND (known.handled_at IS NULL OR known.entry_id IS NOT NULL))`;

/**
 * Reports a comment, a visit or a person. The words are copied from what the server has, so that
 * nobody can report something that wasn't said.
 */
reports.put("/reports/:report", bodyLimit({ maxSize: 4 * 1024 }), async (c) => {
	const id = c.req.param("report");
	const sent = reportFrom(await c.req.json().catch(() => undefined));
	if (!sent || !/^[\w-]{1,100}$/.test(id)) {
		return c.json({ error: "invalid_report" }, 400);
	}
	const { reason, personId, listId, entryId, commentId } = sent;
	const me = c.get("personId");
	const bound = [id, me, reason, personId, listId ?? null, entryId ?? null, commentId ?? null];
	if (await isSentAlready(c, bound)) {
		return c.body(null, 204);
	}
	const today = await c.env.DB.prepare(
		`SELECT count(*) AS sent FROM reports WHERE reporter_id = ?
			AND created_at > unixepoch() - ${24 * anHour}`,
	)
		.bind(me)
		.first<number>("sent");
	if ((today ?? 0) >= mostReportsADay) {
		return c.json({ error: "too_many_reports" }, 429);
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
	const { meta } = await c.env.DB.prepare(
		`INSERT INTO reports (id, reporter_id, reason, person_id, list_id, entry_id, comment_id, words)
		SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, found.words FROM (${what}) AS found
		WHERE ?4 <> ?2 AND NOT ${isKnown}
		ON CONFLICT (id) DO NOTHING`,
	)
		.bind(...bound)
		.run();
	if (!meta.changes) {
		// The same report may have arrived twice at the same moment.
		return (await isSentAlready(c, bound))
			? c.body(null, 204)
			: c.json({ error: "nothing_there" }, 404);
	}
	// The report is safe by now, so this mustn't look as if it had failed.
	await mailUs(c.env, {
		subject: "Something was reported",
		text: `The reason given is "${reason}". Please look within three days. docs/safety.md says how.

Report ${id}`,
	}).catch((error: unknown) => console.error(mailProblem(error)));
	return c.body(null, 204);
});

/** Also when the first try arrived without the phone hearing back. */
async function isSentAlready(c: Context<SignedIn>, bound: Array<string | null>) {
	const found = await c.env.DB.prepare(
		`SELECT 1 WHERE EXISTS (SELECT 1 FROM reports WHERE id = ?1 AND reporter_id = ?2)
			OR ${isKnown}`,
	)
		.bind(...bound)
		.first();
	return found !== null;
}

/**
 * Emails us when a report has waited for too long, once a day at most, without saying what it is.
 * Runs a few times a day, so that none comes close to the three days before we hear of it.
 */
export async function remindUs(env: Cloudflare.Env) {
	const waiting = await env.DB.prepare(
		`SELECT count(*) AS waiting FROM reports
		WHERE handled_at IS NULL AND created_at <= unixepoch() - ${waitsTooLong}
			AND NOT EXISTS (SELECT 1 FROM reports WHERE reminded_at > unixepoch() - ${betweenReminders})`,
	).first<number>("waiting");
	if (!waiting) {
		return;
	}
	try {
		await mailUs(env, {
			subject: waiting === 1 ? "A report is still waiting" : `${waiting} reports are still waiting`,
			text: "Someone sent it two days ago or more, and the app promises that we look within three. docs/safety.md says how.",
		});
	} catch (error) {
		// Not marked, so the next check tries again.
		console.error(mailProblem(error));
		return;
	}
	await env.DB.prepare(
		`UPDATE reports SET reminded_at = unixepoch()
		WHERE handled_at IS NULL AND created_at <= unixepoch() - ${waitsTooLong}`,
	).run();
}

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
