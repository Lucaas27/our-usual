import { Hono } from "hono";
import { mayOpen } from "./lists.ts";
import { noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

const page = 200;

/**
 * What is in the list in `lists` for person ?1. Someone's visits leave when they do, and the
 * list's owner can take any of them out.
 */
export const inList = `FROM list_entries AS entry
	JOIN lists ON lists.id = entry.list_id
	JOIN list_people AS author ON author.list_id = lists.id
		AND author.person_id = entry.person_id AND author.joined_at IS NOT NULL
	JOIN diary ON diary.person_id = entry.person_id AND diary.id = entry.entry_id
	WHERE lists.id = ?2 AND ${mayOpen} AND entry.taken_out = 0 AND diary.body IS NOT NULL`;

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
	now: number;
};

// What was said about the entry in the outer query, oldest first.
const comments = `(SELECT json_group_array(json_object(
		'id', id, 'personId', author_id, 'words', words, 'at', created_at) ORDER BY created_at, rowid)
	FROM list_comments WHERE list_id = entry.list_id AND person_id = entry.person_id
		AND entry_id = entry.entry_id)`;
const reactions = `(SELECT json_group_array(json_object(
		'personId', author_id, 'reaction', reaction, 'at', created_at) ORDER BY created_at, author_id)
	FROM list_reactions WHERE list_id = entry.list_id AND person_id = entry.person_id
		AND entry_id = entry.entry_id)`;

listEntries.get("/lists/:list/entries", async (c) => {
	const [afterPerson = "", afterId = ""] = [c.req.query("person"), c.req.query("after")];
	const bound = [c.get("personId"), c.req.param("list")];
	const [list, entries] = await c.env.DB.batch<Row>([
		c.env.DB.prepare(`SELECT unixepoch() AS now FROM lists WHERE id = ?2 AND ${mayOpen}`).bind(
			...bound,
		),
		c.env.DB.prepare(
			`SELECT diary.person_id, diary.id, diary.kind, entry.added_at, diary.body,
				${comments} AS comments, ${reactions} AS reactions ${inList}
				AND (entry.person_id, entry.entry_id) > (?3, ?4)
			ORDER BY entry.person_id, entry.entry_id LIMIT ${page}`,
		).bind(...bound, afterPerson, afterId),
	]);
	const now = list?.results[0]?.now;
	if (now === undefined) {
		return c.json({ error: "no_list" }, 404);
	}
	const rows = entries?.results ?? [];
	return c.json({
		entries: rows.map(({ person_id, id, kind, added_at, body, ...talk }) => ({
			personId: person_id,
			id,
			kind,
			addedAt: added_at,
			body: forOthers(body),
			comments: readRows(talk.comments),
			reactions: readRows(talk.reactions),
		})),
		more: rows.length === page,
		// A second early, because more could still be added within this one.
		asOf: now - 1,
	});
});

/**
 * What the others in a list, or anyone in a public one, may see. It names what is shared, not what is hidden, so that anything
 * the app adds to a visit later stays private until someone decides otherwise. Never add a price or
 * who was there. A note goes only with a visit whose author said so.
 */
export function forOthers(text: string) {
	const body: unknown = JSON.parse(text);
	const { place, visitedOn, score, wouldGoBack, dishes, photos, note, noteShared }: Shared =
		fieldsOf(body);
	const { name, kind, overtureId, address, position }: SharedPlace = fieldsOf(place);
	return {
		place: { name, kind, overtureId, address, position },
		visitedOn,
		score,
		wouldGoBack,
		dishes,
		photos,
		note: noteShared === true ? note : undefined,
	};
}

// The phone that reads these checks what is in them.
type Shared = {
	place?: unknown;
	visitedOn?: unknown;
	score?: unknown;
	wouldGoBack?: unknown;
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
	const file = await c.env.PHOTOS.get(photoKeyOf(person, visit, photo));
	if (!file) {
		return c.json({ error: "not_here_yet" }, 404);
	}
	return c.body(file.body, 200, {
		"Content-Type": "image/jpeg",
		"X-Content-Type-Options": "nosniff",
	});
});

/** Rows that our own query put into JSON. */
function readRows(text: string) {
	const rows: unknown = JSON.parse(text);
	return rows;
}

/** The list's owner takes something out of it. It stays in its author's diary. */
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

/**
 * Puts these visits and places to try in the lists they now name, and takes them out of the others.
 * It reads the diary as it was kept, so a change that came too late does nothing. A list that the
 * person isn't in is passed over.
 */
export function fileInLists(db: D1Database, personId: string, ids: Array<string>) {
	const named = `SELECT diary.id AS entry_id, list.value AS list_id
		FROM diary, json_each(diary.body, '$.lists') AS list
		WHERE diary.person_id = ?1 AND diary.body IS NOT NULL
			AND diary.id IN (SELECT value FROM json_each(?2))`;
	return [
		db
			.prepare(
				`DELETE FROM list_entries WHERE person_id = ?1
					AND entry_id IN (SELECT value FROM json_each(?2))
					AND (entry_id, list_id) NOT IN (${named})`,
			)
			.bind(personId, JSON.stringify(ids)),
		db
			.prepare(
				`INSERT INTO list_entries (list_id, person_id, entry_id)
				SELECT list_people.list_id, ?1, named.entry_id FROM (${named}) AS named
				JOIN list_people ON list_people.list_id = named.list_id
					AND list_people.person_id = ?1 AND list_people.joined_at IS NOT NULL
				WHERE true ON CONFLICT DO NOTHING`,
			)
			.bind(personId, JSON.stringify(ids)),
	];
}
