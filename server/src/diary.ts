import { Hono } from "hono";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { fileInLists, photoKeyOf } from "./list-entries.ts";
import { isJpeg, noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

const mostChanges = 50;
const largestBody = 32 * 1024;
const largestPhoto = 5 * 1024 * 1024;
const page = 200;

type Kind = "visit" | "want";
/** The phone writes this. The server reads only the names of the photos, and which lists it is in. */
type Body = { photos?: Array<string>; lists?: Array<string> };
/** One visit or place to try. A body of null means it was deleted. */
type Change = { id: string; kind: Kind; changedAt: number; body: Body | null };
type Row = { id: string; kind: Kind; body: string | null; changed_at: number; seq: number };

export const diary = new Hono<SignedIn>();
diary.use(noStore, signedIn);

/**
 * Keeps each change, unless the account already has a later one for the same thing. A deleted visit
 * stays deleted, because its photos are gone. A place to try can be added again.
 */
diary.post(
	"/changes",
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
		const before = await photosIn(c.env.DB, personId, changes);
		await c.env.DB.batch([
			...changes.map((change) => keep(c.env.DB, personId, change)),
			...fileInLists(
				c.env.DB,
				personId,
				changes.map(({ id }) => id),
			),
		]);
		const after = await photosIn(c.env.DB, personId, changes);
		const gone = [...before].filter((key) => !after.has(key));
		if (gone.length > 0) {
			await deletePhotos(c.env.PHOTOS, gone);
		}
		return c.body(null, 204);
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
	bodyLimit({ maxSize: largestPhoto, onError: (c) => c.json({ error: "too_large" }, 413) }),
	async (c) => {
		const key = await photoKey(c);
		if (!key) {
			return c.json({ error: "no_photo" }, 404);
		}
		const photo = new Uint8Array(await c.req.arrayBuffer());
		if (!isJpeg(photo)) {
			return c.json({ error: "not_a_photo" }, 400);
		}
		await c.env.PHOTOS.put(key, photo);
		// The visit may have been deleted while the photo was on its way.
		if (!(await photoKey(c))) {
			await c.env.PHOTOS.delete(key);
			return c.json({ error: "no_photo" }, 404);
		}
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

const keep = (db: D1Database, personId: string, { id, kind, changedAt, body }: Change) =>
	db
		.prepare(
			`INSERT INTO diary (person_id, id, kind, body, changed_at, seq)
			VALUES (?1, ?2, ?3, ?4, ?5,
				(SELECT coalesce(max(seq), 0) + 1 FROM diary WHERE person_id = ?1))
			ON CONFLICT (person_id, id) DO UPDATE
			SET body = excluded.body, changed_at = excluded.changed_at, seq = excluded.seq
			WHERE excluded.changed_at > diary.changed_at AND excluded.kind = diary.kind
				AND (diary.kind = 'want' OR diary.body IS NOT NULL)`,
		)
		.bind(personId, id, kind, body === null ? null : JSON.stringify(body), changedAt);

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
