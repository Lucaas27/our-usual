import { Hono } from "hono";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { notTooMuch, notTooOften } from "./not-too-often.ts";
import { hashOf, newKey } from "./keys.ts";
import { tell } from "./notices.ts";
import { checkPhotos, faceFor, openPhoto } from "./photo-checks.ts";
import { mustAcceptRules, rulesFirst } from "./rules.ts";
import { areApart, isSuspended } from "./safety.ts";
import { noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

const longestName = 50;
const mostPeople = 10;
const mostLists = 100;
/** Counting those of other people too. */
const mostListsInAll = 200;
const mostLinks = 20;
const linkLasts = 14 * 24 * 60 * 60;

// Someone who may not do a thing gets the same answer as for a list that doesn't exist, so that
// trying addresses tells nobody anything.
const noList = (c: Context) => c.json({ error: "no_list" }, 404);
const noInvitation = (c: Context) => c.json({ error: "no_invitation" }, 404);
const tooManyLists = (c: Context) => c.json({ error: "too_many_lists" }, 409);
const isFull = (c: Context) => c.json({ error: "list_full" }, 409);

/**
 * Whether person ?1 is in the list in `lists` and may open it. Everything for the people in a list
 * must use this, so that there is one rule to get right. Anyone else goes through `public-lists.ts`,
 * which shows less. While its owner is suspended, a list is closed to everyone else in it.
 */
export const mayOpen = `(lists.owner_id = ?1 OR (lists.audience <> 'me'
	AND NOT ${areApart("?1", "lists.owner_id")} AND EXISTS (
	SELECT 1 FROM list_people AS me
	WHERE me.list_id = lists.id AND me.person_id = ?1 AND me.joined_at IS NOT NULL)))`;

/**
 * Whether what the person in `who` put in the list in `lists` waits until it is shared again. While
 * a list is "Only me", nobody sees anything of anyone else's in it, and that includes its owner.
 */
export const isPaused = (who: string) => `(lists.audience = 'me' AND ${who} <> lists.owner_id)`;

/**
 * Whether what `who` said in the list in `lists` waits until it is public again. They aren't in it, and
 * can no longer open it to take their words back, so the people in it don't see them either.
 */
export const isGuestGone = (who: string) => `(lists.audience <> 'public' AND NOT EXISTS (
	SELECT 1 FROM list_people AS inside WHERE inside.list_id = lists.id
		AND inside.person_id = ${who} AND inside.joined_at IS NOT NULL))`;

/** Whether the list in `lists` has room. Those who were asked count too. */
const hasRoom = `(SELECT count(*) FROM list_people WHERE list_id = lists.id) < ${mostPeople}`;

/** Whether the person in `who` can be in one more list. */
const canJoinMore = (who: string) => `(SELECT count(*) FROM list_people AS theirs
	WHERE theirs.person_id = ${who} AND theirs.joined_at IS NOT NULL) < ${mostListsInAll}`;

/** Every list person ?1 made or is in. Starting from these keeps everyone else's from being read. */
const mine = `(SELECT id FROM lists WHERE owner_id = ?1
	UNION SELECT list_id FROM list_people WHERE person_id = ?1)`;

const newIn = (
	table: string,
	who: string,
	at: string,
	more = "",
) => `(SELECT count(*) FROM ${table} AS added
	WHERE added.list_id = lists.id AND added.${who} <> ?1 AND NOT ${areApart("?1", `added.${who}`)} ${more}
		AND NOT ${isPaused("added.person_id")} AND added.${at} > coalesce(me.seen_at, me.joined_at))`;

const isTold = `AND NOT ${isGuestGone("added.author_id")}`;

/**
 * How much others have added to the list in `lists` since person ?1 last looked. Each kind is counted
 * by itself, because the database would read all of them for everyone if they were joined first.
 */
const news = `coalesce((SELECT ${newIn("list_entries", "person_id", "added_at", "AND added.taken_out = 0")}
		+ ${newIn("list_comments", "author_id", "created_at", isTold)}
		+ ${newIn("list_reactions", "author_id", "created_at", isTold)}
	FROM list_people AS me WHERE me.list_id = lists.id AND me.person_id = ?1), 0)`;

/** How many links to the list in `lists` nobody has used. Only its owner, person ?1, hears of them. */
const unusedLinks = `iif(owner_id = ?1, (SELECT count(*) FROM list_links
	WHERE list_id = lists.id AND expires_at > unixepoch()), 0)`;

export const lists = new Hono<SignedIn>();
lists.use(noStore);
lists.use("/lists/*", signedIn, notTooMuch);
lists.use("/people/*", signedIn);

/** The lists this person can open, with who is in each, and those they've been asked to join. */
lists.get("/lists", async (c) => {
	const personId = c.get("personId");
	const [open, people, asked] = await c.env.DB.batch<Record<string, string | number | null>>([
		c.env.DB.prepare(
			`SELECT id, name, audience, owner_id, ${unusedLinks} AS links, ${news} AS news, (SELECT shown FROM list_people
				WHERE list_id = lists.id AND person_id = ?1) AS shown FROM lists
			WHERE lists.id IN ${mine} AND ${mayOpen}
			ORDER BY owner_id <> ?1, created_at, id`,
		).bind(personId),
		c.env.DB.prepare(
			`SELECT list_id, people.id, people.name, ${faceFor("?1")} AS photo, joined_at
			FROM list_people JOIN lists ON lists.id = list_id JOIN people ON people.id = person_id
			WHERE lists.id IN ${mine} AND ${mayOpen} AND (joined_at IS NOT NULL OR lists.owner_id = ?1)
				AND NOT ${areApart("?1", "people.id")}
			ORDER BY joined_at IS NULL, joined_at, people.id`,
		).bind(personId),
		c.env.DB.prepare(
			`SELECT lists.id, lists.name, audience, owner.name AS owner FROM list_people
			JOIN lists ON lists.id = list_id JOIN people AS owner ON owner.id = lists.owner_id
			WHERE person_id = ?1 AND joined_at IS NULL AND audience <> 'me'
				AND NOT ${areApart("?1", "lists.owner_id")} ORDER BY lists.id`,
		).bind(personId),
	]);
	const inLists = await Promise.all(
		(people?.results ?? []).map(async (row) => ({
			listId: row.list_id,
			id: row.id,
			name: row.name,
			photo: typeof row.photo === "string" ? await hashOf(row.photo) : null,
			joined: row.joined_at !== null,
		})),
	);
	return c.json({
		lists: (open?.results ?? []).map(
			({ id, name, audience, owner_id, links, news: added, shown }) => ({
				id,
				name,
				audience,
				ownerId: owner_id,
				links,
				news: added,
				// Whether this person lets everyone see their visits here. Null until they answer.
				shown: shown === null ? null : shown === 1,
				people: inLists.filter(({ listId }) => listId === id).map(({ listId: _, ...who }) => who),
			}),
		),
		invitations: (asked?.results ?? []).map(({ id, name, audience, owner }) => ({
			id,
			name,
			audience,
			from: owner,
		})),
	});
});

/** Makes a list, or changes the name of one or who can see it. */
lists.put("/lists/:list", bodyLimit({ maxSize: 4 * 1024 }), async (c) => {
	const id = c.req.param("list");
	if (!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/.test(id)) {
		return noList(c);
	}
	const list = listFrom(await c.req.json().catch(() => undefined));
	if (!list) {
		return c.json({ error: "invalid_list" }, 400);
	}
	const personId = c.get("personId");
	if (
		list.audience === "public" &&
		(await ownList(c, id))?.audience !== "public" &&
		(await mustAcceptRules(c))
	) {
		return rulesFirst(c);
	}
	const [saved] = await c.env.DB.batch([
		c.env.DB.prepare(
			`INSERT INTO lists (id, owner_id, name, audience)
			SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM lists WHERE id = ?1)
				OR ((SELECT count(*) FROM lists WHERE owner_id = ?2) < ${mostLists} AND ${canJoinMore("?2")})
			ON CONFLICT (id) DO UPDATE SET name = excluded.name, audience = excluded.audience
			WHERE lists.owner_id = excluded.owner_id`,
		).bind(id, personId, list.name, list.audience),
		c.env.DB.prepare(
			`INSERT INTO list_people (list_id, person_id, joined_at)
			SELECT id, owner_id, unixepoch() FROM lists WHERE id = ?1 AND owner_id = ?2
			ON CONFLICT DO NOTHING`,
		).bind(id, personId),
		// Made public again later, it is a new question to everyone else in it.
		c.env.DB.prepare(
			`UPDATE list_people SET shown = NULL WHERE list_id = ?1 AND EXISTS (
				SELECT 1 FROM lists WHERE id = ?1 AND owner_id = ?2 AND audience <> 'public')`,
		).bind(id, personId),
		// For good, so that sharing the list again doesn't bring an old link back to life.
		c.env.DB.prepare(
			`DELETE FROM list_links WHERE list_id = ?1 AND EXISTS (
				SELECT 1 FROM lists WHERE id = ?1 AND owner_id = ?2 AND audience = 'me')`,
		).bind(id, personId),
	]);
	if (saved?.meta.changes) {
		c.executionCtx.waitUntil(checkPhotos(c.env));
		return c.body(null, 204);
	}
	const isThere = await c.env.DB.prepare("SELECT 1 FROM lists WHERE id = ?").bind(id).first();
	return isThere ? noList(c) : tooManyLists(c);
});

/** Someone in a public list says whether everyone may see their visits, name and photo there. */
lists.put("/lists/:list/shown", bodyLimit({ maxSize: 1024 }), async (c) => {
	const sent: unknown = await c.req.json().catch(() => undefined);
	const shown =
		typeof sent === "object" && sent !== null && "shown" in sent ? sent.shown : undefined;
	if (typeof shown !== "boolean") {
		return c.json({ error: "invalid_answer" }, 400);
	}
	if (shown && (await mustAcceptRules(c))) {
		return rulesFirst(c);
	}
	const { meta } = await c.env.DB.prepare(
		`UPDATE list_people SET shown = ?3 WHERE list_id = ?1 AND person_id = ?2
			AND joined_at IS NOT NULL AND EXISTS (SELECT 1 FROM lists
				WHERE id = ?1 AND audience = 'public' AND owner_id <> ?2)`,
	)
		.bind(c.req.param("list"), c.get("personId"), shown ? 1 : 0)
		.run();
	return meta.changes ? c.body(null, 204) : noList(c);
});

lists.delete("/lists/:list", async (c) => {
	const { meta } = await c.env.DB.prepare("DELETE FROM lists WHERE id = ? AND owner_id = ?")
		.bind(c.req.param("list"), c.get("personId"))
		.run();
	return meta.changes ? c.body(null, 204) : noList(c);
});

/** A link for the owner to send to one person. */
lists.post("/lists/:list/links", async (c) => {
	const list = await ownList(c, c.req.param("list"));
	if (!list) {
		return noList(c);
	}
	if (list.audience === "me") {
		return c.json({ error: "list_private" }, 409);
	}
	const code = newKey();
	const [, made] = await c.env.DB.batch([
		c.env.DB.prepare("DELETE FROM list_links WHERE expires_at <= unixepoch()"),
		c.env.DB.prepare(
			`INSERT INTO list_links (code_hash, list_id, expires_at) SELECT ?1, ?2, unixepoch() + ?3
			WHERE (SELECT count(*) FROM list_links WHERE list_id = ?2) < ${mostLinks}`,
		).bind(await hashOf(code), c.req.param("list"), linkLasts),
	]);
	return made?.meta.changes ? c.json({ code }) : c.json({ error: "too_many_links" }, 409);
});

/** The owner stops every link that nobody has used. */
lists.delete("/lists/:list/links", async (c) => {
	const id = c.req.param("list");
	if (!(await ownList(c, id))) {
		return noList(c);
	}
	await c.env.DB.prepare("DELETE FROM list_links WHERE list_id = ?").bind(id).run();
	return c.body(null, 204);
});

/** Asks someone the owner already shares a list with. Nobody else can be found this way. */
lists.put("/lists/:list/people/:person", async (c) => {
	const id = c.req.param("list");
	const other = c.req.param("person");
	const list = await ownList(c, id);
	if (!list || !(await know(c.env.DB, c.get("personId"), other))) {
		return noList(c);
	}
	if (list.audience === "me") {
		return c.json({ error: "list_private" }, 409);
	}
	const { meta } = await c.env.DB.prepare(
		`INSERT INTO list_people (list_id, person_id) SELECT id, ?2 FROM lists
		WHERE id = ?1 AND ${hasRoom} ON CONFLICT DO NOTHING`,
	)
		.bind(id, other)
		.run();
	if (meta.changes) {
		c.executionCtx.waitUntil(
			tell(c.env, {
				kind: "invitations",
				list: id,
				from: c.get("personId"),
				to: other,
				did: "invited you to this list",
			}),
		);
	}
	return (await isIn(c.env.DB, id, other)) ? c.body(null, 204) : isFull(c);
});

/**
 * Whether the phone told this person that everyone would see them in the list. Older apps promise
 * the opposite, and ask them afterwards. So does anyone who hasn't accepted the rules.
 */
async function agreedToShow(c: Context<SignedIn>) {
	const sent: unknown = await c.req.json().catch(() => undefined);
	return (
		typeof sent === "object" &&
		sent !== null &&
		"shown" in sent &&
		sent.shown === true &&
		!(await mustAcceptRules(c))
	);
}

/** Says yes to being asked. */
lists.post("/lists/:list/join", bodyLimit({ maxSize: 1024 }), async (c) => {
	const { meta } = await c.env.DB.prepare(
		`UPDATE list_people SET joined_at = coalesce(joined_at, unixepoch()),
			shown = CASE WHEN joined_at IS NULL AND ?3 AND EXISTS (SELECT 1 FROM lists
				WHERE id = list_id AND audience = 'public') THEN 1 ELSE shown END
		WHERE list_id = ?1 AND person_id = ?2
			AND EXISTS (SELECT 1 FROM lists WHERE id = list_id AND audience <> 'me')
			AND (joined_at IS NOT NULL OR ${canJoinMore("?2")})`,
	)
		.bind(c.req.param("list"), c.get("personId"), (await agreedToShow(c)) ? 1 : 0)
		.run();
	if (meta.changes) {
		return c.body(null, 204);
	}
	return (await isInTooMany(c)) ? tooManyLists(c) : noList(c);
});

/** The owner removes someone, or someone leaves or says no. */
lists.delete("/lists/:list/people/:person", async (c) => {
	const id = c.req.param("list");
	const other = c.req.param("person");
	const personId = c.get("personId");
	const isOwner = Boolean(await ownList(c, id));
	if (isOwner && other === personId) {
		return c.json({ error: "owner_stays" }, 409);
	}
	if (!isOwner && other !== personId) {
		return noList(c);
	}
	const [, left] = await c.env.DB.batch([
		// Someone who was removed may still have an unused link, or know who does.
		c.env.DB.prepare(
			`DELETE FROM list_links WHERE list_id = ?1 AND ?3 AND EXISTS (
				SELECT 1 FROM list_people WHERE list_id = ?1 AND person_id = ?2)`,
		).bind(id, other, isOwner ? 1 : 0),
		c.env.DB.prepare("DELETE FROM list_people WHERE list_id = ? AND person_id = ?").bind(id, other),
		// So that joining again later doesn't share it all by surprise. What was taken out stays out.
		c.env.DB.prepare(
			"DELETE FROM list_entries WHERE list_id = ? AND person_id = ? AND taken_out = 0",
		).bind(id, other),
		c.env.DB.prepare("DELETE FROM list_comments WHERE list_id = ? AND author_id = ?").bind(
			id,
			other,
		),
		c.env.DB.prepare("DELETE FROM list_reactions WHERE list_id = ? AND author_id = ?").bind(
			id,
			other,
		),
	]);
	return left?.meta.changes ? c.body(null, 204) : noList(c);
});

const linkedList = `FROM list_links JOIN lists ON lists.id = list_id
	WHERE code_hash = ?1 AND expires_at > unixepoch() AND audience <> 'me'
		AND NOT ${isSuspended("lists.owner_id")}`;

/**
 * The hash of the code in a link. It comes in the body, because an address can be recorded on its way
 * here, and the code lets someone in. Versions of the app up to 1.24 put it in the address, which only
 * workers.dev takes. See own-address.ts.
 */
async function linkFrom(c: Context<SignedIn>) {
	const sent: unknown = c.req.param("code") ?? (await c.req.json().catch(() => undefined));
	const code = typeof sent === "object" && sent !== null && "code" in sent ? sent.code : sent;
	return hashOf(typeof code === "string" ? code : "");
}

/** Who a link is from. It works before signing in, because the link itself is the proof. */
const lookAtLink = async (c: Context<SignedIn>) => {
	const found = await c.env.DB.prepare(
		`SELECT lists.name, audience, (SELECT name FROM people WHERE id = owner_id) AS "from"
		${linkedList}`,
	)
		.bind(await linkFrom(c))
		.first<{ name: string; audience: string; from: string | null }>();
	return found ? c.json(found) : noInvitation(c);
};
lists.get("/invitations/:code", notTooOften, lookAtLink);
lists.post("/invitations/look", notTooOften, bodyLimit({ maxSize: 1024 }), lookAtLink);

const joinWithLink = async (c: Context<SignedIn>) => {
	const code = await linkFrom(c);
	const personId = c.get("personId");
	const id = await c.env.DB.prepare(
		`SELECT lists.id ${linkedList} AND NOT ${areApart("?2", "lists.owner_id")}`,
	)
		.bind(code, personId)
		.first<string>("id");
	if (!id) {
		return noInvitation(c);
	}
	const wasIn = await hasJoined(c.env.DB, id, personId);
	if (!wasIn) {
		// The link still works for when they have left another.
		if (await isInTooMany(c)) {
			return tooManyLists(c);
		}
		// One step, so that of two people with the same link only the first gets in. The link goes
		// only if it let this person in, which leaves it working when the list was full.
		await c.env.DB.batch([
			c.env.DB.prepare(
				`INSERT INTO list_people (list_id, person_id, joined_at, shown)
			SELECT lists.id, ?2, unixepoch(), iif(?3 AND audience = 'public', 1, NULL) ${linkedList} AND (${hasRoom} OR EXISTS (
				SELECT 1 FROM list_people WHERE list_id = lists.id AND person_id = ?2))
			ON CONFLICT (list_id, person_id) DO UPDATE SET joined_at = excluded.joined_at,
				shown = excluded.shown`,
			).bind(code, personId, (await agreedToShow(c)) ? 1 : 0),
			c.env.DB.prepare(
				`DELETE FROM list_links WHERE code_hash = ?1 AND EXISTS (SELECT 1 FROM list_people
			WHERE list_id = list_links.list_id AND person_id = ?2 AND joined_at IS NOT NULL)`,
			).bind(code, personId),
		]);
		if (!(await hasJoined(c.env.DB, id, personId))) {
			const isLeft = await c.env.DB.prepare(`SELECT 1 ${linkedList}`).bind(code).first();
			return isLeft ? isFull(c) : noInvitation(c);
		}
	}
	return c.json({ id });
};
for (const path of ["/invitations/join", "/invitations/:code/join"]) {
	lists.post(path, signedIn, notTooOften, bodyLimit({ maxSize: 1024 }), joinWithLink);
}

lists.get("/people/:person/photo", async (c) => {
	const other = c.req.param("person");
	const photo =
		(await know(c.env.DB, c.get("personId"), other)) &&
		(await c.env.DB.prepare("SELECT photo FROM people WHERE id = ?")
			.bind(other)
			.first<string>("photo"));
	const file =
		photo && (await openPhoto(c.env, c.get("personId"), { personId: other, visitId: "", photo }));
	if (!file) {
		return c.json({ error: "no_photo" }, 404);
	}
	return c.body(file.body, 200, {
		"Content-Type": "image/jpeg",
		"X-Content-Type-Options": "nosniff",
	});
});

const isInTooMany = async (c: Context<SignedIn>) =>
	(await c.env.DB.prepare(`SELECT 1 WHERE ${canJoinMore("?1")}`)
		.bind(c.get("personId"))
		.first()) === null;

const ownList = (c: Context<SignedIn>, id: string) =>
	c.env.DB.prepare("SELECT audience FROM lists WHERE id = ? AND owner_id = ?")
		.bind(id, c.get("personId"))
		.first<{ audience: string }>();

/** Whether both are in a list that the first can open, and neither blocked the other. Only being asked isn't enough. */
async function know(db: D1Database, personId: string, other: string) {
	const shared = await db
		.prepare(
			`SELECT 1 FROM lists JOIN list_people AS them ON them.list_id = lists.id
			WHERE them.person_id = ?2 AND them.joined_at IS NOT NULL AND ${mayOpen}
				AND NOT ${areApart("?1", "?2")} LIMIT 1`,
		)
		.bind(personId, other)
		.first();
	return shared !== null;
}

const isIn = (db: D1Database, listId: string, personId: string) =>
	db
		.prepare("SELECT 1 FROM list_people WHERE list_id = ? AND person_id = ?")
		.bind(listId, personId)
		.first();

const hasJoined = (db: D1Database, listId: string, personId: string) =>
	db
		.prepare(
			"SELECT 1 FROM list_people WHERE list_id = ? AND person_id = ? AND joined_at IS NOT NULL",
		)
		.bind(listId, personId)
		.first();

function listFrom(sent: unknown) {
	if (typeof sent !== "object" || sent === null || !("name" in sent && "audience" in sent)) {
		return undefined;
	}
	const { name, audience } = sent;
	const tidy = typeof name === "string" ? name.replaceAll(/\s+/g, " ").trim() : "";
	return tidy !== "" &&
		tidy.length <= longestName &&
		(audience === "me" || audience === "people" || audience === "public")
		? { name: tidy, audience }
		: undefined;
}
