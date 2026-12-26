import { Hono } from "hono";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { forOthers, photoKeyOf } from "./list-entries.ts";
import { mailProblem, mailUs } from "./mail.ts";
import { faceFor, photosFor } from "./photo-checks.ts";
import { noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

// Reporting, and making sure that someone looks. `docs/safety.md` says how we do that.

const mostReportsADay = 10;
const reasons = new Set(["unkind", "sexual_or_violent", "spam", "other"]);

const anHour = 60 * 60;
/** The app promises to look as soon as possible, so nothing should ever wait for this long. */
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
 *
 * It never asks whether the reporter can see the thing now. Someone could otherwise post abuse, then
 * remove or block whoever it was aimed at, or take it away, and be safe from a report. Nothing here
 * remembers who once saw what, so the server can't tell a stranger from someone who was removed. The
 * IDs are long and random, so whoever has them almost surely saw it. A thing that is gone, or never
 * was, gets the same answer as one that is there, and the report then says that nothing was found.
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
	const words = commentId
		? `SELECT words FROM list_comments WHERE id = ?7 AND author_id = ?4 AND list_id = ?5
			AND entry_id = ?6`
		: entryId
			? `SELECT iif(diary.body ->> '$.noteShared', diary.body ->> '$.note', NULL)
				FROM list_entries JOIN diary USING (person_id) WHERE diary.id = entry_id
				AND person_id = ?4 AND list_id = ?5 AND entry_id = ?6`
			: "people.name";
	const { meta } = await c.env.DB.prepare(
		`INSERT INTO reports (id, reporter_id, reason, person_id, list_id, entry_id, comment_id, words)
		SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, (${words}) FROM people
		WHERE people.id = ?4 AND ?4 <> ?2 AND NOT ${isKnown}
		ON CONFLICT (id) DO NOTHING`,
	)
		.bind(...bound)
		.run();
	if (!meta.changes) {
		// The same report may have arrived twice at the same moment. Otherwise it is about themselves, or
		// about nobody who has an account.
		return (await isSentAlready(c, bound))
			? c.body(null, 204)
			: c.json({ error: "nothing_there" }, 404);
	}
	await keepWhatItIsAbout(c.env, id).catch((error: unknown) => console.error(error));
	// The report is safe by now, so this mustn't look as if it had failed.
	await mailUs(c.env, {
		subject: "Something was reported",
		text: `The reason given is "${reason}". Please look as soon as possible. docs/safety.md says how.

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

/** Where the photos of a report are, until we have looked. They go with the account, like the rest. */
const keptPhoto = (personId: string, reportId: string, name: string) =>
	`people/${personId}/reports/${reportId}/${name}`;

/**
 * Copies what others could see of a reported visit, or the photo of a reported person. The photos are
 * copies, because their author could put another picture under the same name. A comment is only words,
 * and the report has those already.
 *
 * A visit that isn't in that list any more is its author's alone again, so nothing of it is copied.
 */
async function keepWhatItIsAbout(env: Cloudflare.Env, id: string) {
	const about = await env.DB.prepare(
		`SELECT reports.person_id AS personId, reports.entry_id AS entryId,
			json_set(diary.body, '$.photos', json(${photosFor("''")})) AS body, ${faceFor("''")} AS photo
		FROM reports JOIN people ON people.id = reports.person_id
		LEFT JOIN list_entries AS entry ON entry.list_id = reports.list_id
			AND entry.person_id = reports.person_id AND entry.entry_id = reports.entry_id
		LEFT JOIN diary ON diary.person_id = entry.person_id AND diary.id = entry.entry_id
		WHERE reports.id = ? AND comment_id IS NULL`,
	)
		.bind(id)
		.first<{
			personId: string;
			entryId: string | null;
			body: string | null;
			photo: string | null;
		}>();
	if (!about) {
		return;
	}
	const { personId, entryId, body, photo } = about;
	const visit = body === null ? undefined : forOthers(body, false);
	const photos =
		entryId === null
			? photo === null
				? []
				: [{ name: "face.jpg", key: photo }]
			: namesIn(visit?.photos).map((name) => ({ name, key: photoKeyOf(personId, entryId, name) }));
	// The words first, because they are the quickest to lose.
	const names = photos.map(({ name }) => name);
	await env.DB.prepare("UPDATE reports SET kept = ? WHERE id = ?")
		.bind(JSON.stringify({ visit, photos: names }), id)
		.run();
	await Promise.all(
		photos.map(async ({ name, key }) => {
			const file = await env.PHOTOS.get(key);
			if (file) {
				await env.PHOTOS.put(keptPhoto(personId, id, name), file.body);
			}
		}),
	);
	// The account may have been deleted meanwhile, and then nothing of it may stay.
	if (!(await env.DB.prepare("SELECT 1 FROM reports WHERE id = ?").bind(id).first())) {
		await env.PHOTOS.delete(names.map((name) => keptPhoto(personId, id, name)));
	}
}

const namesIn = (photos: unknown) =>
	Array.isArray(photos) ? photos.filter((name) => typeof name === "string") : [];

/** How many reports are cleared at a time. The free plan allows each run only so much work. */
const mostCleared = 20;

/** Lets go of what was kept for reports that we have looked at. */
export async function clearHandled(env: Cloudflare.Env) {
	const { results } = await env.DB.prepare(
		`SELECT id, person_id AS personId, kept ->> '$.photos' AS photos FROM reports
		WHERE handled_at IS NOT NULL AND kept IS NOT NULL LIMIT ${mostCleared}`,
	).all<{ id: string; personId: string; photos: string }>();
	const files = results.flatMap(({ id, personId, photos }) =>
		namesIn(JSON.parse(photos)).map((name) => keptPhoto(personId, id, name)),
	);
	if (files.length > 0) {
		await env.PHOTOS.delete(files);
	}
	await env.DB.prepare(
		"UPDATE reports SET kept = NULL WHERE id IN (SELECT value FROM json_each(?))",
	)
		.bind(JSON.stringify(results.map(({ id }) => id)))
		.run();
}

/**
 * Emails us when a report has waited for too long, once a day at most, without saying what it is.
 * Runs a few times a day, so that none waits much longer than that before we hear of it.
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
			text: "Someone sent it two days ago or more, and the app promises that we look as soon as possible. docs/safety.md says how.",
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
		!(isIdOrNone(listId) && isIdOrNone(entryId) && isIdOrNone(commentId)) ||
		// A visit is always in a list, and a comment is always about a visit.
		!listId !== !entryId ||
		(commentId && !entryId)
	) {
		return undefined;
	}
	return { reason, personId, listId, entryId, commentId };
}

const isIdOrNone = (value: unknown): value is string | undefined =>
	value === undefined || (typeof value === "string" && value.length <= 100);
