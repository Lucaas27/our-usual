import { Hono } from "hono";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import {
	hasRoomForPhoto,
	hasWrittenTooMuch,
	mostBytes,
	mostEntries,
	noteWritten,
} from "./account-limits.ts";
import { saveHeld } from "./held.ts";
import { fileInLists, photoKeyOf } from "./list-entries.ts";
import { notTooManyChanges, notTooManyPhotos } from "./not-too-often.ts";
import { checkPhotos, noteUpload } from "./photo-checks.ts";
import { canAcceptRules } from "./rules.ts";
import { isJpeg, noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

const mostChanges = 50;
const largestBody = 32 * 1024;
/** The app makes them a few hundred kilobytes each. */
const largestPhoto = 3 * 1024 * 1024;
const page = 200;
/** How far ahead of the server's clock a phone's may be, in milliseconds. */
const aheadAtMost = 5 * 60 * 1000;

type Kind = "visit" | "want";
/**
 * The phone writes this. The server reads only the names of the photos, which lists it is in, and
 * whether it says how the dishes were.
 */
type Body = { photos?: Array<string>; lists?: Array<string> };
/** One visit or place to try. A body of null means it was deleted. */
type Change = { id: string; kind: Kind; changedAt: number; body: Body | null };
/** What the account has instead of a change that came too late for it. */
type Late = { id: string; changedAt: number; seq: number };
type Row = { id: string; kind: Kind; body: string | null; changed_at: number; seq: number };

export const diary = new Hono<SignedIn>();
diary.use(noStore, signedIn);

/**
 * Keeps each change, unless the account already has a later one for the same thing. A deleted visit
 * stays deleted, because its photos are gone. A place to try can be added again.
 *
 * A full account keeps what fits, and names the rest. The answer is 413 because older versions of the
 * app then send each change by itself, keep the ones that were refused, and carry on. The answer also
 * names what the account has a later change for, so that the phone can tell whether it knew.
 */
diary.post(
	"/changes",
	notTooManyChanges,
	bodyLimit({
		maxSize: mostChanges * largestBody,
		onError: (c) => c.json({ error: "too_large" }, 413),
	}),
	async (c) => {
		const changes = changesFrom(await c.req.json().catch(() => undefined));
		if (!changes) {
			return c.json({ error: "invalid_changes" }, 400);
		}
		const personId = c.get("personId");
		if (await hasWrittenTooMuch(c.env.DB, personId)) {
			return c.json({ error: "too_many_tries" }, 429);
		}
		const ids = changes.map(({ id }) => id);
		const before = await photosIn(c.env.DB, personId, changes);
		const results = await c.env.DB.batch([
			...changes.map((change) => keep(c.env.DB, personId, change)),
			...fileInLists(c.env.DB, personId, ids, canAcceptRules(c)),
			forgetPhotos(c.env.DB, personId, ids),
		]);
		await noteWritten(c.env.DB, personId, results);
		const after = await photosIn(c.env.DB, personId, changes);
		const gone = [...before].filter((key) => !after.has(key));
		if (gone.length > 0) {
			await saveHeld(c.env, personId);
			await deletePhotos(c.env.PHOTOS, gone);
		}
		c.executionCtx.waitUntil(checkPhotos(c.env));
		const passedOver = changes.filter((_, index) => results[index]?.results.length === 0);
		const { refused, late } = await whyPassedOver(c.env.DB, personId, passedOver);
		if (refused.length > 0) {
			return c.json({ error: "account_full", refused, ...(late.length > 0 && { late }) }, 413);
		}
		return late.length > 0 ? c.json({ late }) : c.body(null, 204);
	},
);

/** What changed since a phone last asked, oldest first. */
diary.get("/changes", async (c) => {
	const since = Number(c.req.query("since") ?? 0);
	if (!Number.isSafeInteger(since) || since < 0) {
		return c.json({ error: "invalid_since" }, 400);
	}
	const { results } = await c.env.DB.prepare(
		"SELECT id, kind, body, changed_at, seq FROM diary WHERE person_id = ? AND seq > ? ORDER BY seq LIMIT ?",
	)
		.bind(c.get("personId"), since, page)
		.all<Row>();
	return c.json({
		changes: results.map(({ id, kind, body, changed_at }) => ({
			id,
			kind,
			changedAt: changed_at,
			body: body === null ? null : readBody(body),
		})),
		next: results.at(-1)?.seq ?? since,
		more: results.length === page,
	});
});

function readBody(text: string) {
	const body: unknown = JSON.parse(text);
	if (!isBody(body)) {
		// Never null here, because a phone would take that for a deleted visit.
		throw new Error("A diary row isn't an object");
	}
	return body;
}

const photoPath = "/visits/:visit/photos/:photo";

diary.put(
	photoPath,
	notTooManyPhotos,
	bodyLimit({ maxSize: largestPhoto, onError: (c) => c.json({ error: "too_large" }, 413) }),
	async (c) => {
		const key = await photoKey(c);
		if (!key) {
			return c.json({ error: "no_photo" }, 404);
		}
		const place = [c.get("personId"), c.req.param("visit"), c.req.param("photo")] as const;
		if (!(await hasRoomForPhoto(c.env.DB, ...place))) {
			return c.json({ error: "account_full" }, 413);
		}
		const photo = new Uint8Array(await c.req.arrayBuffer());
		if (!isJpeg(photo)) {
			return c.json({ error: "not_a_photo" }, 400);
		}
		// It may replace one of the same name.
		await saveHeld(c.env, c.get("personId"));
		const before = await c.env.PHOTOS.head(key);
		const now = await c.env.PHOTOS.put(key, photo);
		await notePhoto(c.env.DB, ...place);
		const [personId, visitId, name] = place;
		await noteUpload(c.env.DB, { personId, visitId, photo: name }, photo, { before, now });
		// The visit may have been deleted while the photo was on its way.
		if (!(await photoKey(c))) {
			await c.env.PHOTOS.delete(key);
			return c.json({ error: "no_photo" }, 404);
		}
		c.executionCtx.waitUntil(checkPhotos(c.env));
		return c.body(null, 204);
	},
);

diary.get(photoPath, async (c) => {
	const key = await photoKey(c);
	if (!key) {
		return c.json({ error: "no_photo" }, 404);
	}
	const file = await c.env.PHOTOS.get(key);
	if (!file) {
		// The phone that took it hasn't sent it yet.
		return c.json({ error: "not_here_yet" }, 404);
	}
	return c.body(file.body, 200, {
		"Content-Type": "image/jpeg",
		"X-Content-Type-Options": "nosniff",
	});
});

/**
 * What is kept of a change to something that is here already. An app from before dishes could be rated
 * leaves the ratings out, because it doesn't know of them, or not yet. They then stay as they were. One
 * that knows them always sends them, also when there are none.
 */
const withRatings = `iif(json_type(excluded.body, '$.dishRatings') IS NULL
		AND json_type(diary.body, '$.dishRatings') IS NOT NULL AND excluded.body IS NOT NULL,
	json_set(excluded.body, '$.dishRatings', diary.body -> '$.dishRatings'), excluded.body)`;

/**
 * Does nothing if the account has no room for it. A change that makes something smaller, or deletes
 * it, always fits. So does deleting what the account never had, but then there's nothing to keep.
 *
 * A phone whose clock is far ahead gets the server's time instead, or nobody's later change could
 * win. The phone's own time still decides whether it is later than what is here. Gives a row back
 * only if it kept the change.
 */
const keep = (db: D1Database, personId: string, { id, kind, changedAt, body }: Change) =>
	db
		.prepare(
			`INSERT INTO diary (person_id, id, kind, body, changed_at, seq)
			SELECT ?1, ?2, ?3, ?4, ?5,
				(SELECT coalesce(max(seq), 0) + 1 FROM diary WHERE person_id = ?1)
			FROM (SELECT 1) LEFT JOIN diary_totals AS total ON total.person_id = ?1
			LEFT JOIN diary AS old ON old.person_id = ?1 AND old.id = ?2
			WHERE (?4 IS NULL OR old.body IS NOT NULL OR coalesce(total.entries, 0) < ${mostEntries})
				AND (coalesce(length(CAST(?4 AS BLOB)), 0) <= length(CAST(old.body AS BLOB))
					OR (?4 IS NULL AND old.id IS NOT NULL)
					OR coalesce(total.bytes, 0) - coalesce(length(CAST(old.body AS BLOB)), 0)
						+ iif(old.id IS NULL, 200 + length(CAST(?2 AS BLOB)), 0)
						+ coalesce(length(CAST(?4 AS BLOB)), 0) <= ${mostBytes})
			ON CONFLICT (person_id, id) DO UPDATE
			SET body = ${withRatings}, changed_at = excluded.changed_at, seq = excluded.seq
			WHERE ?6 > diary.changed_at AND excluded.kind = diary.kind
				AND (diary.kind = 'want' OR diary.body IS NOT NULL)
			RETURNING seq`,
		)
		.bind(
			personId,
			id,
			kind,
			body === null ? null : JSON.stringify(body),
			changedAt > Date.now() + aheadAtMost ? Date.now() : changedAt,
			changedAt,
		);

/**
 * Of the changes that weren't kept, those that the account had no room for, and those that it has a
 * later change for. One about a deleted visit is neither.
 */
async function whyPassedOver(db: D1Database, personId: string, changes: Array<Change>) {
	if (changes.length === 0) {
		return { refused: [], late: [] };
	}
	const { results } = await db
		.prepare(
			`SELECT id, kind, changed_at AS changedAt, seq, body IS NULL AS isGone FROM diary
			WHERE person_id = ?1 AND id IN (SELECT value FROM json_each(?2))`,
		)
		.bind(personId, JSON.stringify(changes.map(({ id }) => id)))
		.all<Late & { kind: Kind; isGone: number }>();
	const here = new Map(results.map((row) => [row.id, row]));
	const refused: Array<string> = [];
	const late: Array<Late> = [];
	for (const { id, kind, changedAt, body } of changes) {
		const row = here.get(id);
		if (row && (row.kind !== kind || (kind === "visit" && row.isGone))) {
			continue;
		}
		if (row && row.changedAt > changedAt) {
			late.push({ id, changedAt: row.changedAt, seq: row.seq });
		} else if (body !== null && row?.changedAt !== changedAt) {
			refused.push(id);
		}
	}
	return { refused, late };
}

/** Remembers that a photo is in the bucket, if its visit still has it. */
const notePhoto = (db: D1Database, personId: string, visitId: string, photo: string) =>
	db
		.prepare(
			`INSERT INTO diary_photos (person_id, visit_id, photo)
			SELECT person_id, id, ?3 FROM diary WHERE person_id = ?1 AND id = ?2
				AND EXISTS (SELECT 1 FROM json_each(diary.body, '$.photos') WHERE value = ?3)
			ON CONFLICT DO NOTHING`,
		)
		.bind(personId, visitId, photo)
		.run();

/** Forgets the photos that these visits no longer have. */
const forgetPhotos = (db: D1Database, personId: string, ids: Array<string>) =>
	db
		.prepare(
			`DELETE FROM diary_photos WHERE person_id = ?1
				AND visit_id IN (SELECT value FROM json_each(?2))
				AND NOT EXISTS (SELECT 1 FROM diary, json_each(diary.body, '$.photos') AS named
					WHERE diary.person_id = ?1 AND diary.id = diary_photos.visit_id
						AND named.value = diary_photos.photo)`,
		)
		.bind(personId, JSON.stringify(ids));

/** Where a photo is kept, but only if it belongs to one of this person's visits. */
async function photoKey(c: Context<SignedIn>) {
	const personId = c.get("personId");
	const id = c.req.param("visit") ?? "";
	const photo = c.req.param("photo") ?? "";
	const key = photoKeyOf(personId, id, photo);
	const visit = { id, kind: "visit", changedAt: 0, body: null } as const;
	return (await photosIn(c.env.DB, personId, [visit])).has(key) ? key : undefined;
}

/** Where the photos are of the visits among these, as the account has them now. */
async function photosIn(db: D1Database, personId: string, changes: Array<Change>) {
	const ids = changes.flatMap(({ kind, id }) => (kind === "visit" ? [id] : []));
	const { results } = await db
		.prepare(
			`SELECT diary.id, photo.value AS photo FROM diary, json_each(diary.body, '$.photos') AS photo
			WHERE person_id = ?1 AND kind = 'visit' AND body IS NOT NULL
				AND diary.id IN (SELECT value FROM json_each(?2))`,
		)
		.bind(personId, JSON.stringify(ids))
		.all<{ id: string; photo: string }>();
	return new Set(results.map(({ id, photo }) => photoKeyOf(personId, id, photo)));
}

async function deletePhotos(bucket: R2Bucket, keys: Array<string>) {
	// The bucket takes at most 1,000 at a time, and 50 visits can't have more than 300.
	await bucket.delete(keys);
}

function changesFrom(sent: unknown): Array<Change> | undefined {
	const changes = isObject(sent) && "changes" in sent ? sent.changes : undefined;
	return Array.isArray(changes) &&
		changes.length > 0 &&
		changes.length <= mostChanges &&
		changes.every(isChange)
		? changes
		: undefined;
}

const isObject = (value: unknown): value is object =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const isBody = (value: unknown): value is Body => isObject(value);

/**
 * Checks what the server relies on. The rest of a body is the phone's own, and the phone that reads
 * it back checks it, so that one odd visit can't stop the others from being saved.
 */
function isChange(value: unknown): value is Change {
	if (!isObject(value) || !("id" in value && "kind" in value && "changedAt" in value)) {
		return false;
	}
	const { id, kind, changedAt } = value;
	const body = "body" in value ? value.body : undefined;
	return (
		typeof id === "string" &&
		(kind === "visit"
			? /^[\w-]{1,100}$/.test(id)
			: kind === "want" && id !== "" && id.length <= 500) &&
		Number.isSafeInteger(changedAt) &&
		Number(changedAt) >= 0 &&
		(body === null ||
			(isObject(body) &&
				JSON.stringify(body).length <= largestBody &&
				(!("lists" in body) || isListOfLists(body.lists)) &&
				(kind === "want" || ("photos" in body && isPhotoList(body.photos)))))
	);
}

const isPhotoList = (value: unknown) =>
	Array.isArray(value) &&
	value.length <= 6 &&
	value.every((name) => typeof name === "string" && /^[\w-]{1,100}\.jpe?g$/i.test(name));

/** A phone from before lists sends none. */
const isListOfLists = (value: unknown) =>
	Array.isArray(value) &&
	value.length <= 100 &&
	value.every((id) => typeof id === "string" && id.length <= 100);
