import { Hono } from "hono";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { holdUrgent, saveHeldOf } from "./held.ts";
import { forOthers, photoKeyOf } from "./list-entries.ts";
import { mailProblem, mailUs } from "./mail.ts";
import { reportsLink } from "./owner.ts";
import { faceFor, photosFor } from "./photo-checks.ts";
import { noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

// Reporting, and making sure that someone looks. `docs/safety.md` says how we do that.

/** One that a child may be in danger has a count of its own, so that it always gets through. */
const mostReportsADay = 10;
const inDanger = "child_in_danger";
const reasons = new Set([inDanger, "unkind", "sexual_or_violent", "spam", "other"]);
/** The app lets nobody type more. */
const longestDetails = 1000;

const anHour = 60 * 60;
/** The app promises to look within 3 to 5 business days, so we want to hear of it well before that. */
const waitsTooLong = 48 * anHour;
/** A little less than a day, because the check never runs at quite the same second. */
const betweenReminders = 20 * anHour;

export const reports = new Hono<SignedIn>();
reports.use("/reports/*", noStore, signedIn);

/**
 * Whether person ?2 told us of this already. A visit or comment stays hidden from whoever reported
 * it, so once is enough. A person can do something new after we looked. That a child may be in danger
 * is news, whatever they told us before.
 */
const isKnown = `EXISTS (SELECT 1 FROM reports AS known WHERE known.reporter_id = ?2
	AND known.person_id = ?4 AND known.entry_id IS ?6 AND known.comment_id IS ?7
	AND (known.entry_id IS NOT NULL OR known.list_id IS ?5)
	AND (?3 <> '${inDanger}' OR known.reason = ?3)
	AND (known.handled_at IS NULL OR known.entry_id IS NOT NULL))`;

/**
 * Reports a comment, a visit, a place to try, the name of a list or a person. The words are copied from what the server has, so that
 * nobody can report something that wasn't said.
 *
 * It never asks whether the reporter can see the thing now. Someone could otherwise post abuse, then
 * remove or block whoever it was aimed at, or take it away, and be safe from a report. Nothing here
 * remembers who once saw what, so the server can't tell a stranger from someone who was removed. The
 * IDs are long and random, so whoever has them almost surely saw it. A thing that is gone, or never
 * was, gets the same answer as one that is there, and the report then says that nothing was found.
 */
reports.put("/reports/:report", bodyLimit({ maxSize: 16 * 1024 }), async (c) => {
	const id = c.req.param("report");
	const sent = reportFrom(await c.req.json().catch(() => undefined));
	if (!sent || !/^[\w-]{1,100}$/.test(id)) {
		return c.json({ error: "invalid_report" }, 400);
	}
	const { reason, personId, listId, entryId, commentId, details } = sent;
	const me = c.get("personId");
	const bound = [id, me, reason, personId, listId ?? null, entryId ?? null, commentId ?? null];
	if (await isSentAlready(c, bound)) {
		return c.body(null, 204);
	}
	const today = await c.env.DB.prepare(
		`SELECT count(*) AS sent FROM reports WHERE reporter_id = ?
			AND (reason = '${inDanger}') = ? AND created_at > unixepoch() - ${24 * anHour}`,
	)
		.bind(me, reason === inDanger ? 1 : 0)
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
			: listId
				? "SELECT name FROM lists WHERE id = ?5 AND owner_id = ?4"
				: "people.name";
	const { meta } = await c.env.DB.prepare(
		`INSERT INTO reports (id, reporter_id, reason, person_id, list_id, entry_id, comment_id, words, details)
		SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, (${words}), ?8 FROM people
		WHERE people.id = ?4 AND ?4 <> ?2 AND NOT ${isKnown}
		ON CONFLICT (id) DO NOTHING`,
	)
		.bind(...bound, details)
		.run();
	if (!meta.changes) {
		// The same report may have arrived twice at the same moment. Otherwise it is about themselves, or
		// about nobody who has an account.
		return (await isSentAlready(c, bound))
			? c.body(null, 204)
			: c.json({ error: "nothing_there" }, 404);
	}
	// The report is safe by now, so nothing below may look as if it had failed.
	const isHeld = await keepWhatItIsAbout(c.env, id, reason === inDanger);
	await mailUs(c.env, mailAbout(c.env, id, reason, details !== null, isHeld)).catch(
		(error: unknown) => console.error(mailProblem(error)),
	);
	return c.body(null, 204);
});

const log = (error: unknown) => console.error(error);

/** Never says what was reported, or what someone added. */
const mailAbout = (
	env: Cloudflare.Env,
	id: string,
	reason: string,
	hasDetails: boolean,
	isHeld: boolean,
) => {
	const isUrgent = reason === inDanger;
	const link = reportsLink(env, `/report/${id}`);
	return {
		subject: isUrgent ? "URGENT: a child may be in danger" : "Something was reported",
		text: `${
			isUrgent
				? `Someone reported that a child may be in danger. Please look now, before any other report. If a child is in danger at this moment, call 999. ${
						isHeld
							? "The server holds a copy for up to 7 days, even if the account is deleted."
							: "It ISN'T held, so it may go if they delete something: use the hold command first."
					}`
				: `The reason given is "${reason}". The app promises that we look within 3 to 5 business days.`
		}${hasDetails ? " They added something in their own words." : ""} docs/safety.md says how.

Report ${id}${link && `\n${link}`}`,
	};
};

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
 * copies, because their author could put another picture under the same name. A comment and the name of
 * a list are only words, and the report has those already.
 *
 * A visit that isn't in that list any more is its author's alone again, so nothing of it is copied.
 *
 * An urgent one is also held, before its photos are copied, so that deleting the account can't undo it.
 * Says whether that worked. It never throws.
 */
async function keepWhatItIsAbout(env: Cloudflare.Env, id: string, isUrgent: boolean) {
	const about = await noteWhatItIsAbout(env, id).catch(log);
	const isHeld = isUrgent && (await holdUrgent(env, id).catch(log)) === true;
	if (about) {
		await copyPhotos(env, id, about).catch(log);
	}
	if (isHeld) {
		await saveHeldOf(env, id).catch(log);
	}
	// Without a note of what it is about, only the account and the words are held.
	return isHeld && about !== undefined;
}

type About = { personId: string; photos: Array<{ name: string; key: string }> };

/** Nothing to look up is null, and undefined is only for one that failed. */
async function noteWhatItIsAbout(env: Cloudflare.Env, id: string): Promise<About | null> {
	const about = await env.DB.prepare(
		`SELECT reports.person_id AS personId, reports.entry_id AS entryId,
			json_set(diary.body, '$.photos', json(${photosFor("''")})) AS body, ${faceFor("''")} AS photo
		FROM reports JOIN people ON people.id = reports.person_id
		LEFT JOIN list_entries AS entry ON entry.list_id = reports.list_id
			AND entry.person_id = reports.person_id AND entry.entry_id = reports.entry_id
		LEFT JOIN diary ON diary.person_id = entry.person_id AND diary.id = entry.entry_id
		WHERE reports.id = ? AND comment_id IS NULL
			AND (reports.entry_id IS NOT NULL OR reports.list_id IS NULL)`,
	)
		.bind(id)
		.first<{
			personId: string;
			entryId: string | null;
			body: string | null;
			photo: string | null;
		}>();
	if (!about) {
		return null;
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
	await env.DB.prepare("UPDATE reports SET kept = ? WHERE id = ?")
		.bind(JSON.stringify({ visit, photos: photos.map(({ name }) => name) }), id)
		.run();
	return { personId, photos };
}

async function copyPhotos(env: Cloudflare.Env, id: string, { personId, photos }: About) {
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
		await env.PHOTOS.delete(photos.map(({ name }) => keptPhoto(personId, id, name)));
	}
}

const namesIn = (photos: unknown) =>
	Array.isArray(photos) ? photos.filter((name) => typeof name === "string") : [];

/** How many reports are cleared at a time. The free plan allows each run only so much work. */
const mostCleared = 20;

/** Lets go of what was kept for reports that we have looked at, once a copy is made of what is held. */
export async function clearHandled(env: Cloudflare.Env) {
	const { results } = await env.DB.prepare(
		`SELECT id, person_id AS personId, kept ->> '$.photos' AS photos FROM reports
		WHERE handled_at IS NOT NULL AND kept IS NOT NULL AND NOT EXISTS (SELECT 1 FROM held_files
			JOIN held_reports ON held_reports.id = report_id
			WHERE report_id = reports.id AND state = 'waiting' AND until > unixepoch()) LIMIT ${mostCleared}`,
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
	const link = reportsLink(env, "/");
	try {
		await mailUs(env, {
			subject: waiting === 1 ? "A report is still waiting" : `${waiting} reports are still waiting`,
			text: `Someone sent it two days ago or more, and the app promises that we look within 3 to 5 business days. docs/safety.md says how.${link && `\n\n${link}`}`,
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
	details?: unknown;
};

function reportFrom(sent: unknown) {
	const { reason, personId, listId, entryId, commentId, details }: SentReport =
		typeof sent === "object" && sent !== null ? { ...sent } : {};
	if (
		typeof reason !== "string" ||
		!reasons.has(reason) ||
		typeof personId !== "string" ||
		!(isIdOrNone(listId) && isIdOrNone(entryId) && isIdOrNone(commentId)) ||
		// A visit is always in a list, and a comment is always about a visit.
		(entryId && !listId) ||
		(commentId && !entryId)
	) {
		return undefined;
	}
	return {
		reason,
		personId,
		listId,
		entryId,
		commentId,
		// Cut short and not turned down, because the report matters more.
		details: (typeof details === "string" && details.trim().slice(0, longestDetails)) || null,
	};
}

const isIdOrNone = (value: unknown): value is string | undefined =>
	value === undefined || (typeof value === "string" && value.length <= 100);
