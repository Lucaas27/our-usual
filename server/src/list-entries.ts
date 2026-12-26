import { Hono } from "hono";
import { mostInList } from "./account-limits.ts";
import { hashOf } from "./keys.ts";
import { isGuestGone, isPaused, mayOpen } from "./lists.ts";
import { mild } from "./mild-words.ts";
import { faceFor, hiddenIn, openPhoto, photosFor } from "./photo-checks.ts";
import { hasAccepted } from "./rules.ts";
import { areApart, isKeptAway, isReported, isWaiting, whyPhotosWait } from "./safety.ts";
import { noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

const page = 200;

/**
 * What is in the list in `lists` for person ?1. Someone's visits leave when they do, and the
 * list's owner can take any of them out. While it is "Only me", only its owner's are there.
 */
export const inList = `FROM list_entries AS entry
	JOIN lists ON lists.id = entry.list_id
	JOIN list_people AS author ON author.list_id = lists.id
		AND author.person_id = entry.person_id AND author.joined_at IS NOT NULL
	JOIN diary ON diary.person_id = entry.person_id AND diary.id = entry.entry_id
	WHERE lists.id = ?2 AND ${mayOpen} AND entry.taken_out = 0 AND diary.body IS NOT NULL
		AND NOT ${isPaused("entry.person_id")} AND NOT ${isKeptAway}`;

export const listEntries = new Hono<SignedIn>();
listEntries.use(noStore);
listEntries.use("/lists/*", signedIn);

type Row = {
	person_id: string;
	id: string;
	kind: string;
	added_at: number;
	body: string;
	comments: string;
	reactions: string;
	interested: string;
	wait: string | null;
	photos: string;
	hidden: string;
	now: number;
	audience: string;
};

/**
 * What was said about the entry in the outer query, oldest first, without what person ?1 reported or
 * anything from someone they are apart from. `which` can leave out more of what is in `talk`.
 */
export const saidAbout = (which = "") => `(SELECT json_group_array(json_object(
		'id', id, 'personId', author_id, 'words', words, 'at', created_at) ORDER BY created_at, rowid)
	FROM list_comments AS talk WHERE list_id = entry.list_id AND person_id = entry.person_id
		AND entry_id = entry.entry_id AND NOT ${areApart("?1", "talk.author_id")}
		AND NOT ${isReported} ${which}) AS comments,
	(SELECT json_group_array(json_object(
		'personId', author_id, 'reaction', reaction, 'at', created_at) ORDER BY created_at, author_id)
	FROM list_reactions AS talk WHERE list_id = entry.list_id AND person_id = entry.person_id
		AND entry_id = entry.entry_id AND NOT ${areApart("?1", "talk.author_id")}
		${which}) AS reactions`;

/** Who is interested in the entry in the outer query, without anyone that person ?1 is apart from. */
const interestedIn = `(SELECT json_group_array(author_id ORDER BY author_id) FROM list_interests AS one
	WHERE one.list_id = entry.list_id AND one.person_id = entry.person_id
		AND one.entry_id = entry.entry_id AND NOT ${areApart("?1", "one.author_id")}) AS interested`;

/** Everything said in any list, about any entry. */
export const allTalk = `(SELECT list_id, person_id, entry_id, author_id, public FROM list_comments
	UNION ALL SELECT list_id, person_id, entry_id, author_id, public FROM list_reactions)`;

export type Speaker = { id: string; name: string | null; photo: string | null };
/** People who said something in a public list without being in it, for the phone to name. */
export const guestsFrom = (rows: Array<Speaker>) =>
	Promise.all(
		rows.map(async ({ id, name, photo }) => ({
			id,
			name: name && mild(name),
			photo: photo && (await hashOf(photo)),
		})),
	);

listEntries.get("/lists/:list/entries", async (c) => {
	const [afterPerson = "", afterId = ""] = [c.req.query("person"), c.req.query("after")];
	const bound = [c.get("personId"), c.req.param("list")];
	const [list, entries, guests] = await c.env.DB.batch<Row & Speaker>([
		c.env.DB.prepare(
			`SELECT unixepoch() AS now, audience FROM lists WHERE id = ?2 AND ${mayOpen}`,
		).bind(...bound),
		c.env.DB.prepare(
			`SELECT diary.person_id, diary.id, diary.kind, entry.added_at, diary.body,
				iif(entry.person_id = ?1 AND lists.audience = 'public'
					AND (lists.owner_id = ?1 OR author.shown = 1),
					${whyPhotosWait("entry.person_id", "entry.entry_id")}, NULL) AS wait,
				${photosFor("?1")} AS photos, ${hiddenIn("?1")} AS hidden,
				${saidAbout(`AND NOT ${isGuestGone("talk.author_id")}`)}, ${interestedIn} ${inList}
				AND (entry.person_id, entry.entry_id) > (?3, ?4)
			ORDER BY entry.person_id, entry.entry_id LIMIT ${page}`,
		).bind(...bound, afterPerson, afterId),
		// They, and what they said, show only for as long as the list is public.
		c.env.DB.prepare(
			`SELECT people.id, people.name, iif(${isWaiting("people.id")}, NULL, ${faceFor("?1")}) AS photo
			FROM lists JOIN people ON people.id IN (
				SELECT author_id FROM ${allTalk} AS talk
				WHERE talk.list_id = lists.id)
			WHERE lists.id = ?2 AND lists.audience = 'public' AND ${mayOpen}
				AND NOT ${areApart("?1", "people.id")}
				AND NOT EXISTS (SELECT 1 FROM list_people
				WHERE list_id = lists.id AND person_id = people.id AND joined_at IS NOT NULL)`,
		).bind(...bound),
	]);
	const now = list?.results[0]?.now;
	if (now === undefined) {
		return c.json({ error: "no_list" }, 404);
	}
	const rows = entries?.results ?? [];
	const isPublic = list?.results[0]?.audience === "public";
	return c.json({
		entries: rows.map(
			({ person_id, id, kind, added_at, body, wait, photos, hidden, interested, ...talk }) => ({
				personId: person_id,
				id,
				kind,
				addedAt: added_at,
				body: {
					...forOthers(body, isPublic),
					...(kind === "visit" && { photos: readRows(photos) }),
				},
				// For its author only: why people outside the list don't see its photos yet.
				photosWait: wait ? readRows(wait) : undefined,
				// The same: which of them nobody else sees, because of a check.
				hiddenPhotos: hidden === "[]" ? undefined : readRows(hidden),
				comments: isPublic ? mildComments(talk.comments) : readRows(talk.comments),
				reactions: readRows(talk.reactions),
				// Only places to try have any. Never add these to what people outside the list get.
				interested: kind === "want" ? readRows(interested) : undefined,
			}),
		),
		guests: await guestsFrom(guests?.results ?? []),
		more: rows.length === page,
		// A second early, because more could still be added within this one.
		asOf: now - 1,
	});
});

/**
 * What the others in a list, or anyone in a public one, may see. It names what is shared, not what is
 * hidden, so that anything the app adds to a visit later stays private until someone decides
 * otherwise. Never add a price, who was there or how they rated a dish. A note goes only with a visit
 * whose author said so. Older apps still say whether they would go back, which nobody gets any more.
 */
export function forOthers(text: string, isPublic: boolean) {
	const body: unknown = JSON.parse(text);
	const { place, visitedOn, score, dishes, photos, note, noteShared }: Shared = fieldsOf(body);
	const { name, kind, overtureId, address, position }: SharedPlace = fieldsOf(place);
	return {
		place: { name, kind, overtureId, address, position },
		visitedOn,
		score,
		dishes,
		photos,
		note:
			noteShared !== true ? undefined : isPublic && typeof note === "string" ? mild(note) : note,
	};
}

// The phone that reads these checks what is in them.
type Shared = {
	place?: unknown;
	visitedOn?: unknown;
	score?: unknown;
	dishes?: unknown;
	photos?: unknown;
	note?: unknown;
	noteShared?: unknown;
};
type SharedPlace = {
	name?: unknown;
	kind?: unknown;
	overtureId?: unknown;
	address?: unknown;
	position?: unknown;
};
const fieldsOf = (value: unknown) =>
	typeof value === "object" && value !== null ? { ...value } : {};

listEntries.get("/lists/:list/people/:person/visits/:visit/photos/:photo", async (c) => {
	const { list, person, visit, photo } = c.req.param();
	const found = await c.env.DB.prepare(
		`SELECT 1 ${inList} AND diary.person_id = ?3 AND diary.id = ?4 AND diary.kind = 'visit'
			AND EXISTS (SELECT 1 FROM json_each(diary.body, '$.photos') WHERE value = ?5)`,
	)
		.bind(c.get("personId"), list, person, visit, photo)
		.first();
	if (!found) {
		return c.json({ error: "no_photo" }, 404);
	}
	const file = await openPhoto(c.env, c.get("personId"), {
		personId: person,
		visitId: visit,
		photo,
	});
	if (!file) {
		return c.json({ error: "not_here_yet" }, 404);
	}
	return c.body(file.body, 200, {
		"Content-Type": "image/jpeg",
		"X-Content-Type-Options": "nosniff",
	});
});

/** Rows that our own query put into JSON. */
export function readRows(text: string) {
	const rows: unknown = JSON.parse(text);
	return rows;
}

/** Comments that everyone can read, from our own query. */
export function mildComments(text: string) {
	const comments: unknown = JSON.parse(text, (key, value: unknown) =>
		key === "words" && typeof value === "string" ? mild(value) : value,
	);
	return comments;
}

/**
 * The list's owner takes something out of it, for good. It stays in its author's diary, but nothing
 * that either of them does later puts it back in this list.
 */
listEntries.delete("/lists/:list/people/:person/entries/:entry", async (c) => {
	const { list, person, entry } = c.req.param();
	const { meta } = await c.env.DB.prepare(
		`UPDATE list_entries SET taken_out = 1 WHERE list_id = ?1 AND person_id = ?2 AND entry_id = ?3
			AND EXISTS (SELECT 1 FROM lists WHERE id = ?1 AND owner_id = ?4)`,
	)
		.bind(list, person, entry, c.get("personId"))
		.run();
	return meta.changes ? c.body(null, 204) : c.json({ error: "no_entry" }, 404);
});

/** Where a visit's photo is kept. */
export const photoKeyOf = (personId: string, visitId: string, photo: string) =>
	`people/${personId}/visits/${visitId}/${photo}`;

/** What person ?1's diary names a list for, where `which` holds. */
const named = (
	which: string,
) => `SELECT diary.id AS entry_id, list.value AS list_id, diary.changed_at
	FROM diary, json_each(diary.body, '$.lists') AS list
	WHERE diary.person_id = ?1 AND diary.body IS NOT NULL AND ${which}`;

/**
 * Puts those in the lists they name, where `mayGoIn` holds. A list that the person isn't in is passed
 * over, and so is one where they have as many as one person may.
 *
 * The row of something that was taken out always stays, because it is what keeps it out.
 */
const putIn = (which: string, mayGoIn: string) => `WITH fresh AS MATERIALIZED (
		SELECT DISTINCT list_people.list_id, named.entry_id FROM (${named(which)}) AS named
		JOIN list_people ON list_people.list_id = named.list_id
			AND list_people.person_id = ?1 AND list_people.joined_at IS NOT NULL
		WHERE NOT EXISTS (SELECT 1 FROM list_entries AS entry
			WHERE entry.list_id = named.list_id AND entry.person_id = ?1
				AND entry.entry_id = named.entry_id)
			AND ${mayGoIn}
	), had AS MATERIALIZED (
		SELECT list_id, (SELECT count(*) FROM list_entries AS entry
			WHERE entry.list_id = lists.list_id AND entry.person_id = ?1
				AND entry.taken_out = 0) AS count
		FROM (SELECT DISTINCT list_id FROM fresh) AS lists
	)
	INSERT INTO list_entries (list_id, person_id, entry_id)
	SELECT list_id, ?1, entry_id FROM (
		SELECT fresh.list_id, fresh.entry_id, had.count
			+ row_number() OVER (PARTITION BY fresh.list_id ORDER BY fresh.entry_id) AS place
		FROM fresh JOIN had ON had.list_id = fresh.list_id)
	WHERE place <= ${mostInList} ON CONFLICT DO NOTHING`;

/**
 * Puts these visits and places to try in the lists they now name, and takes them out of the others.
 * It reads the diary as it was kept, so a change that came too late does nothing.
 *
 * Someone who still has to accept the rules, in an app that can ask them, gets nothing into a public
 * list. The diary must be saved all the same. `fileWaiting` puts it in once they accept.
 */
export function fileInLists(
	db: D1Database,
	personId: string,
	ids: Array<string>,
	canAcceptRules: boolean,
) {
	const these = "diary.id IN (SELECT value FROM json_each(?2))";
	return [
		db
			.prepare(
				`DELETE FROM list_entries WHERE person_id = ?1 AND taken_out = 0
					AND entry_id IN (SELECT value FROM json_each(?2))
					AND (entry_id, list_id) NOT IN (SELECT entry_id, list_id FROM (${named(these)}))`,
			)
			.bind(personId, JSON.stringify(ids)),
		db
			.prepare(
				putIn(
					these,
					`(?3 = 0 OR ${hasAccepted("?1")} OR NOT EXISTS (SELECT 1 FROM lists
						WHERE lists.id = named.list_id AND lists.audience = 'public'))`,
				),
			)
			.bind(personId, JSON.stringify(ids), canAcceptRules ? 1 : 0),
	];
}

/**
 * Puts what waited for its author to accept the rules in its lists. Run it with their yes. What they
 * ticked before they last joined a list stays out, so that coming back doesn't share it all again.
 */
export const fileWaiting = (db: D1Database, personId: string) =>
	db
		.prepare(
			putIn("1", `named.changed_at >= list_people.joined_at * 1000 AND ${hasAccepted("?1")}`),
		)
		.bind(personId);
