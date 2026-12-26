import { Hono } from "hono";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { hashOf } from "./keys.ts";
import {
	allTalk,
	forOthers,
	guestsFrom,
	mildComments,
	readRows,
	saidAbout,
} from "./list-entries.ts";
import type { Speaker } from "./list-entries.ts";
import { mild } from "./mild-words.ts";
import { notTooMuchReading } from "./not-too-often.ts";
import { coverFor, faceFor, flaggedIn, openPhoto, photosFor } from "./photo-checks.ts";
import { areApart, isKeptAway, isWaiting, whyPhotosWait } from "./safety.ts";
import { noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

// Public lists, for people who aren't in them. They can look, comment and react, but not add a visit.
// They see less than those who are in: no places to try, nothing said before the list was public,
// nothing from anyone in it who hasn't agreed to be shown, and the month of each visit without its day.

const mostLists = 50;
/** Of one person in a town, so that nobody can fill the page alone. */
const mostOfOne = 3;
const mostPhotos = 4;
const page = 200;
const widestKm = 25;
const kmInADegree = 111.32;
const longestKind = 50;
const longestPlace = 100;
const mostDishes = 20;
/** The app lets nobody type a longer one. */
const longestDish = 100;
/** Of different people, before a dish is offered, so that nobody can put words in front of strangers alone. */
const enoughHadIt = 2;

/** Whether the person in `who` is shown to person ?1 in the public list in `lists`. */
const isShown = `lists.audience = 'public' AND who.joined_at IS NOT NULL
	AND (who.person_id = lists.owner_id OR who.shown = 1)
	AND NOT ${areApart("?1", "who.person_id")} AND NOT ${areApart("?1", "lists.owner_id")}`;

/**
 * The visits that anyone may see, for person ?1. Everything here that reads from a list must use
 * this, as everything for the people in one uses `mayOpen`.
 */
export const shownVisits = `FROM lists
	JOIN list_people AS who ON who.list_id = lists.id
	JOIN list_entries AS entry ON entry.list_id = lists.id AND entry.person_id = who.person_id
	JOIN diary ON diary.person_id = entry.person_id AND diary.id = entry.entry_id
	WHERE ${isShown} AND entry.taken_out = 0 AND diary.kind = 'visit' AND diary.body IS NOT NULL
		AND NOT ${isKeptAway}`;

/**
 * Whether person ?1 may see what is in `talk`: it was said in public, and not by someone in the list
 * who stays hidden. Everyone sees their own.
 */
export const isHeard = `talk.public = 1 AND NOT ${areApart("?1", "talk.author_id")} AND (talk.author_id = ?1 OR NOT EXISTS (
	SELECT 1 FROM list_people AS speaker JOIN lists AS theirs ON theirs.id = speaker.list_id
	WHERE speaker.list_id = talk.list_id AND speaker.person_id = talk.author_id
		AND speaker.joined_at IS NOT NULL AND speaker.shown IS NOT 1
		AND speaker.person_id <> theirs.owner_id))`;

/** Everyone whose words or reactions person ?1 can see in the public list ?2. */
const speakers = `SELECT talk.author_id FROM ${allTalk} AS talk
	WHERE talk.list_id = ?2 AND ${isHeard} AND (talk.person_id, talk.entry_id) IN (
		SELECT entry.person_id, entry.entry_id ${shownVisits} AND lists.id = ?2)`;

const isPhotoWaiting = isWaiting("entry.person_id", "entry.entry_id");
/** The photo of the person in `people`, once person ?1 may see it. */
const face = `iif(${isWaiting("people.id")}, NULL, ${faceFor("?1")}) AS photo`;

export const publicLists = new Hono<SignedIn>();
publicLists.use("/public/*", noStore, signedIn, notTooMuchReading);

const noList = { error: "no_list" };
const noPhoto = { error: "no_photo" };

type FoundRow = {
	id: string;
	name: string;
	owner_id: string;
	owner: string | null;
	places: number;
	photos: string;
};

/**
 * For each list, how many people outside it reacted to what was `found` in it. Each counts once,
 * however much they react, and nobody in the list counts, so its people can't lift it themselves.
 * `CROSS JOIN` makes the database start from what was found.
 */
const outsiders = `SELECT talk.list_id, count(DISTINCT talk.author_id) AS people
	FROM found CROSS JOIN list_reactions AS talk ON talk.list_id = found.list_id
		AND talk.person_id = found.person_id AND talk.entry_id = found.entry_id
	WHERE ${isHeard} AND NOT EXISTS (SELECT 1 FROM list_people AS inside
		WHERE inside.list_id = talk.list_id AND inside.person_id = talk.author_id
			AND inside.joined_at IS NOT NULL)
	GROUP BY talk.list_id`;

/**
 * What a list in a search is worth before its size counts: its places that more than one person has
 * been to, and the people outside it who reacted. Invented visits add nothing to it. It is worked out
 * from what was found and nothing else, so the order says nothing about visits that aren't public.
 */
const worth = `count(DISTINCT iif(found.place IN (SELECT place FROM found
		WHERE place IS NOT NULL GROUP BY place HAVING count(DISTINCT person_id) > 1), found.place, NULL))
	+ coalesce((SELECT outsiders.people FROM outsiders WHERE outsiders.list_id = lists.id), 0)`;

/** The month and never the day, because most visits are added that day, and an order gives it away. */
const addedIn = "strftime('%Y-%m', entry.added_at, 'unixepoch')";

/** Public lists by the visits that match, those with the most of `first` first, then of places. */
const foundLists = (
	matching: string,
	{ photosFirst = "", ofOne = mostLists + 1, first = "0" } = {},
) => `WITH found AS MATERIALIZED (
		SELECT lists.id AS list_id, entry.person_id, entry.entry_id, ${addedIn} AS added_in,
			coalesce(diary.body ->> '$.place.overtureId', lower(trim(diary.body ->> '$.place.name'))) AS place,
			iif(${isPhotoWaiting}, NULL, ${coverFor("?1")}) AS photo
		${shownVisits} ${matching}
	), outsiders AS MATERIALIZED (${outsiders})
	SELECT * FROM (SELECT *, row_number() OVER (PARTITION BY owner_id
		ORDER BY worth DESC, places DESC, latest DESC, id) AS nth
	FROM (SELECT lists.id, lists.name, lists.owner_id, owner.name AS owner,
		max(found.added_in) AS latest, ${first} AS worth,
		count(DISTINCT found.place) AS places,
		(SELECT json_group_array(json_object('personId', person_id, 'id', entry_id, 'photo', photo))
			FROM (SELECT * FROM found AS shot WHERE shot.list_id = lists.id AND photo IS NOT NULL
				ORDER BY ${photosFirst} added_in DESC, entry_id LIMIT ${mostPhotos})) AS photos
	FROM found JOIN lists ON lists.id = found.list_id JOIN people AS owner ON owner.id = lists.owner_id
	GROUP BY lists.id)) WHERE nth <= ${ofOne} ORDER BY worth DESC, places DESC, latest DESC, id
	LIMIT ${mostLists + 1}`;

const foundFrom = (rows: Array<FoundRow>) => ({
	lists: rows.slice(0, mostLists).map(({ id, name, owner_id, owner, places, photos }) => ({
		id,
		name: mild(name),
		ownerId: owner_id,
		owner: owner && mild(owner),
		places,
		photos: readRows(photos),
	})),
	more: rows.length > mostLists,
});

/**
 * What was asked, as text. The town and the place come in the body, because an address can be
 * recorded on its way here. Versions of the app up to 1.24 put them in the address, which only
 * workers.dev takes. See own-address.ts.
 */
async function askedFrom(c: Context<SignedIn>): Promise<Record<string, string | undefined>> {
	if (c.req.method !== "POST") {
		return c.req.query();
	}
	const sent: unknown = await c.req.json().catch(() => undefined);
	return Object.fromEntries(
		Object.entries(typeof sent === "object" && sent !== null ? sent : {}).flatMap(
			([name, value]: [string, unknown]) =>
				typeof value === "string" || typeof value === "number" ? [[name, String(value)]] : [],
		),
	);
}
const smallBody = bodyLimit({ maxSize: 1024 });

/**
 * Public lists with places around a town, by their `worth`. The phone names the kinds, so a kind that
 * nobody uses finds nothing.
 */
const findLists = async (c: Context<SignedIn>) => {
	const asked = await askedFrom(c);
	const near = nearFrom(asked);
	const kind = asked.kind ?? null;
	if (!near || (kind?.length ?? 0) > longestKind) {
		return c.json({ error: "invalid_search" }, 400);
	}
	const { results } = await c.env.DB.prepare(
		foundLists(
			`AND diary.body ->> '$.place.position.latitude' BETWEEN ?2 AND ?3
			AND diary.body ->> '$.place.position.longitude' BETWEEN ?4 AND ?5
			AND (?6 IS NULL OR diary.body ->> '$.place.kind' = ?6)`,
			{ ofOne: mostOfOne, first: worth },
		),
	)
		.bind(c.get("personId"), near.south, near.north, near.west, near.east, kind)
		.all<FoundRow>();
	return c.json(foundFrom(results));
};
publicLists.get("/public/lists", findLists);
publicLists.post("/public/lists/search", smallBody, findLists);

/**
 * Someone who shows themselves in a public list, and all the public lists where they do. The others
 * they are in stay out of it, even those that whoever asks is in too, because the app knows those.
 */
publicLists.get("/public/people/:person", async (c) => {
	const [me, id] = [c.get("personId"), c.req.param("person")];
	const isTheirs = `SELECT lists.id FROM lists JOIN list_people AS who ON who.list_id = lists.id
		WHERE ${isShown} AND who.person_id = ?2`;
	const person = await c.env.DB.prepare(
		`SELECT name, ${face}, strftime('%Y-%m', created_at, 'unixepoch') AS joinedIn
		FROM people WHERE id = ?2 AND EXISTS (${isTheirs})`,
	)
		.bind(me, id)
		.first<{ name: string | null; photo: string | null; joinedIn: string }>();
	if (!person) {
		return c.json({ error: "no_person" }, 404);
	}
	const { results } = await c.env.DB.prepare(
		foundLists(`AND lists.id IN (${isTheirs})`, { photosFirst: "person_id <> ?2," }),
	)
		.bind(me, id)
		.all<FoundRow>();
	return c.json({
		id,
		name: person.name && mild(person.name),
		photo: person.photo && (await hashOf(person.photo)),
		// Someone new who takes another's name and photo then looks new. The month is all that anyone needs.
		joinedIn: person.joinedIn,
		...foundFrom(results),
	});
});

/**
 * What at least two others had at a real place, by how many of them, for the phone to suggest. It says
 * nothing about who they are. The phone knows by itself what is in the lists this person is in.
 */
const findDishes = async (c: Context<SignedIn>) => {
	const { place } = await askedFrom(c);
	if (!place || place.length > longestPlace) {
		return c.json({ error: "invalid_place" }, 400);
	}
	const { results } = await c.env.DB.prepare(
		`SELECT min(trim(dish.value)) AS name, count(DISTINCT had.person_id) AS people
		FROM (SELECT DISTINCT entry.person_id, entry.entry_id, diary.body ${shownVisits}
			AND diary.body ->> '$.place.overtureId' = ?2 AND entry.person_id <> ?1) AS had,
			json_each(had.body, '$.dishes') AS dish
		WHERE dish.type = 'text' AND trim(dish.value) <> '' AND length(dish.value) <= ${longestDish}
		GROUP BY lower(trim(dish.value)) HAVING people >= ${enoughHadIt} ORDER BY people DESC, name LIMIT ${mostDishes}`,
	)
		.bind(c.get("personId"), place)
		.all<{ name: string; people: number }>();
	// A suggestion with a letter missing would be no use, so those with a swear word are left out.
	return c.json({ dishes: results.filter(({ name }) => mild(name) === name) });
};
publicLists.get("/public/dishes", findDishes);
publicLists.post("/public/dishes", smallBody, findDishes);

/** One public list: the people in it who agreed to be shown, their visits, and what was said. */
publicLists.get("/public/lists/:list", async (c) => {
	const id = c.req.param("list");
	const [afterPerson = "", afterId = ""] = [c.req.query("person"), c.req.query("after")];
	const me = c.get("personId");
	const [people, visits, guests] = await c.env.DB.batch<
		Record<string, string | number | null> & Speaker
	>([
		c.env.DB.prepare(
			`SELECT lists.name AS list, lists.owner_id, people.id, people.name, ${face}, unixepoch() AS now
			FROM lists JOIN list_people AS who ON who.list_id = lists.id
			JOIN people ON people.id = who.person_id WHERE ${isShown} AND lists.id = ?2
			ORDER BY people.id <> lists.owner_id, who.joined_at, people.id`,
		).bind(me, id),
		c.env.DB.prepare(
			`SELECT diary.person_id, diary.id, diary.body,
				iif(${isPhotoWaiting}, '[]', ${photosFor("?1")}) AS photos, ${flaggedIn("?1")} AS flagged,
				iif(entry.person_id = ?1, ${whyPhotosWait("entry.person_id", "entry.entry_id")}, NULL) AS wait,
				${saidAbout(`AND ${isHeard}`)}
			${shownVisits} AND lists.id = ?2 AND (entry.person_id, entry.entry_id) > (?3, ?4)
			ORDER BY entry.person_id, entry.entry_id LIMIT ${page}`,
		).bind(me, id, afterPerson, afterId),
		c.env.DB.prepare(
			`SELECT id, name, ${face} FROM people WHERE id IN (${speakers}) AND NOT EXISTS (
				SELECT 1 FROM lists JOIN list_people AS who ON who.list_id = lists.id
				WHERE ${isShown} AND lists.id = ?2 AND who.person_id = people.id)`,
		).bind(me, id),
	]);
	// The owner is always shown, so nobody means that there is no such public list.
	const first = people?.results[0];
	if (!first) {
		return c.json(noList, 404);
	}
	const rows = visits?.results ?? [];
	return c.json({
		id,
		name: mild(String(first.list)),
		ownerId: first.owner_id,
		people: await Promise.all(
			(people?.results ?? []).map(async (row) => ({
				id: row.id,
				name: row.name && mild(row.name),
				photo: typeof row.photo === "string" ? await hashOf(row.photo) : null,
				joined: true,
			})),
		),
		entries: rows.map((row) => ({
			personId: row.person_id,
			id: row.id,
			kind: "visit",
			// Most visits are added that same day. The phone sorts by a number, so it gets one.
			addedAt: 0,
			body: { ...forOutsiders(String(row.body)), photos: readRows(String(row.photos)) },
			photosWait: row.wait ? readRows(String(row.wait)) : undefined,
			flagged: row.flagged === "[]" ? undefined : readRows(String(row.flagged)),
			comments: mildComments(String(row.comments)),
			reactions: withoutTimes(String(row.reactions)),
		})),
		guests: await guestsFrom(guests?.results ?? []),
		more: rows.length === page,
		asOf: first.now,
	});
});

/**
 * What anyone may see of a visit. Where someone goes on which days says a lot about them, so this
 * gives the first of the month and never the day. It is a whole date because versions of the app up
 * to 1.26 leave out a visit without one. Later ones show the month alone.
 */
function forOutsiders(text: string) {
	const { visitedOn, ...body } = forOthers(text, true);
	const month = typeof visitedOn === "string" && /^(\d{4}-\d{2})-\d{2}$/.exec(visitedOn)?.[1];
	return { ...body, visitedOn: month ? `${month}-01` : undefined };
}

/** Reactions from our own query. Nobody outside is shown when they came, and that is often the day. */
function withoutTimes(text: string) {
	const reactions: unknown = JSON.parse(text, (key, value: unknown) => (key === "at" ? 0 : value));
	return reactions;
}

publicLists.get("/public/lists/:list/people/:person/photo", async (c) => {
	const [me, personId] = [c.get("personId"), c.req.param("person")];
	const photo = await c.env.DB.prepare(
		`SELECT photo FROM people WHERE id = ?3 AND NOT ${isWaiting("people.id")} AND (id IN (${speakers}) OR EXISTS (
			SELECT 1 FROM lists JOIN list_people AS who ON who.list_id = lists.id
			WHERE ${isShown} AND lists.id = ?2 AND who.person_id = ?3))`,
	)
		.bind(me, c.req.param("list"), personId)
		.first<string>("photo");
	const file = photo && (await openPhoto(c.env, me, { personId, visitId: "", photo }));
	return file ? c.body(file.body, 200, jpeg) : c.json(noPhoto, 404);
});

publicLists.get("/public/lists/:list/people/:person/visits/:visit/photos/:photo", async (c) => {
	const { list, person, visit, photo } = c.req.param();
	const found = await c.env.DB.prepare(
		`SELECT 1 ${shownVisits} AND lists.id = ?2 AND diary.person_id = ?3 AND diary.id = ?4
			AND NOT ${isPhotoWaiting}
			AND EXISTS (SELECT 1 FROM json_each(diary.body, '$.photos') WHERE value = ?5)`,
	)
		.bind(c.get("personId"), list, person, visit, photo)
		.first();
	const file =
		found &&
		(await openPhoto(c.env, c.get("personId"), { personId: person, visitId: visit, photo }));
	return file ? c.body(file.body, 200, jpeg) : c.json(noPhoto, 404);
});

const jpeg = { "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff" };

/** The square around a town. Never logged or kept, because someone may be looking near home. */
function nearFrom({ latitude, longitude, km }: Record<string, string | undefined>) {
	const [lat, lon, reach] = [latitude, longitude, km].map((text) =>
		text ? Number(text) : Number.NaN,
	);
	if (
		lat === undefined ||
		lon === undefined ||
		reach === undefined ||
		!(Math.abs(lat) <= 85 && Math.abs(lon) <= 180 && reach > 0 && reach <= widestKm)
	) {
		return undefined;
	}
	const tall = reach / kmInADegree;
	const wide = tall / Math.cos((lat * Math.PI) / 180);
	return { south: lat - tall, north: lat + tall, west: lon - wide, east: lon + wide };
}
