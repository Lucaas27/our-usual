import { Hono } from "hono";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { hashOf } from "./keys.ts";
import { inList } from "./list-entries.ts";
import { isGuestGone, mayOpen } from "./lists.ts";
import { problemOf, tell, wants } from "./notices.ts";
import { isHeard, shownVisits } from "./public-lists.ts";
import { mustAcceptRules, rulesFirst } from "./rules.ts";
import { areApart } from "./safety.ts";
import { noStore, signedIn } from "./signed-in.ts";
import type { SignedIn } from "./signed-in.ts";

const longestComment = 500;
const mostComments = 200;
/** Kept for the people in the list, so that nobody else can take up all the room. */
const forThoseInIt = 50;
/** About one visit, from someone who isn't in the list, so that nobody can fill it up alone. */
const mostFromGuest = 20;
const reactions = new Set(["yum", "fire", "laugh", "eyes"]);

const isIn = `EXISTS (SELECT 1 FROM list_people WHERE list_id = ?2 AND person_id = ?1
	AND joined_at IS NOT NULL)`;

/**
 * The visit ?4 of person ?3 in list ?2, if person ?1 may say something about it: they are in that
 * list, or it is public and the visit is one that everyone sees. The last column says whether
 * everyone can then read what they say.
 */
const entryToTalkAbout = `SELECT lists.id, entry.person_id, entry.entry_id, ?1,
		lists.audience = 'public' AS public ${inList}
		AND entry.person_id = ?3 AND entry.entry_id = ?4 AND ${isIn}
	UNION SELECT lists.id, entry.person_id, entry.entry_id, ?1, 1 ${shownVisits}
		AND lists.id = ?2 AND entry.person_id = ?3 AND entry.entry_id = ?4`;

/** Whether what this person says here could be read by everyone, and they must accept the rules first. */
async function needsRules(c: Context<SignedIn>, bound: Array<string>) {
	return (
		(await mustAcceptRules(c)) &&
		(await c.env.DB.prepare(`SELECT 1 FROM (${entryToTalkAbout}) WHERE public = 1`)
			.bind(...bound)
			.first()) !== null
	);
}

/** How many comments on that visit show now, so that nobody is told of too many that they can't see. */
const commentsThere = `(SELECT count(*) FROM list_comments AS talk JOIN lists ON lists.id = talk.list_id
	WHERE talk.list_id = ?2 AND talk.person_id = ?3 AND talk.entry_id = ?4
		AND NOT ${isGuestGone("talk.author_id")})`;

export const listTalk = new Hono<SignedIn>();
listTalk.use(noStore);
listTalk.use("/lists/*", signedIn);

const entryPath = "/lists/:list/people/:person/entries/:entry";

listTalk.put(`${entryPath}/comments/:comment`, bodyLimit({ maxSize: 8 * 1024 }), async (c) => {
	const { list, person, entry, comment } = c.req.param();
	const words = wordsFrom(await c.req.json().catch(() => undefined));
	if (!words || !/^[\w-]{1,100}$/.test(comment)) {
		return c.json({ error: "invalid_comment" }, 400);
	}
	const bound = [c.get("personId"), list, person, entry];
	if (await needsRules(c, bound)) {
		return rulesFirst(c);
	}
	const { meta } = await c.env.DB.prepare(
		`INSERT INTO list_comments (list_id, person_id, entry_id, author_id, public, id, words)
		SELECT found.*, ?5, ?6 FROM (${entryToTalkAbout}) AS found
		WHERE ${commentsThere} < iif(${isIn}, ${mostComments}, ${mostComments - forThoseInIt})
			AND (${isIn} OR (SELECT count(*) FROM list_comments WHERE list_id = ?2 AND person_id = ?3
				AND entry_id = ?4 AND author_id = ?1) < ${mostFromGuest})
		ON CONFLICT (id) DO NOTHING`,
	)
		.bind(...bound, comment, words)
		.run();
	if (meta.changes) {
		c.executionCtx.waitUntil(
			tellAboutComment(c.env, { list, person, entry, comment }, c.get("personId")),
		);
		return c.body(null, 204);
	}
	// The first try may have arrived without the phone hearing back.
	const isThere = await c.env.DB.prepare(
		`SELECT 1 FROM list_comments WHERE author_id = ?1 AND list_id = ?2 AND person_id = ?3
			AND entry_id = ?4 AND id = ?5`,
	)
		.bind(...bound, comment)
		.first();
	if (isThere) {
		return c.body(null, 204);
	}
	// Someone else's comment with the same id gets the same answer as a visit that isn't there.
	const canTalk = await c.env.DB.prepare(
		`SELECT 1 FROM (${entryToTalkAbout}) WHERE NOT EXISTS (SELECT 1 FROM list_comments WHERE id = ?5)`,
	)
		.bind(...bound, comment)
		.first();
	return canTalk ? c.json({ error: "too_many_comments" }, 409) : c.json({ error: "no_entry" }, 404);
});

/** Whoever wrote a comment can delete it, and so can the list's owner. */
listTalk.delete("/lists/:list/comments/:comment", async (c) => {
	const { list, comment } = c.req.param();
	const { meta } = await c.env.DB.prepare(
		`DELETE FROM list_comments WHERE id = ?1 AND list_id = ?2 AND (author_id = ?3
			OR EXISTS (SELECT 1 FROM lists WHERE id = ?2 AND owner_id = ?3))`,
	)
		.bind(comment, list, c.get("personId"))
		.run();
	return meta.changes ? c.body(null, 204) : c.json({ error: "no_comment" }, 404);
});

listTalk.put(`${entryPath}/reactions/:reaction`, async (c) => {
	const { list, person, entry, reaction } = c.req.param();
	if (!reactions.has(reaction)) {
		return c.json({ error: "invalid_reaction" }, 400);
	}
	const bound = [c.get("personId"), list, person, entry];
	if (await needsRules(c, bound)) {
		return rulesFirst(c);
	}
	const [found, added] = await c.env.DB.batch([
		c.env.DB.prepare(entryToTalkAbout).bind(...bound),
		c.env.DB.prepare(
			`INSERT INTO list_reactions (list_id, person_id, entry_id, author_id, public, reaction)
			SELECT found.*, ?5 FROM (${entryToTalkAbout}) AS found WHERE true ON CONFLICT DO NOTHING`,
		).bind(...bound, reaction),
	]);
	const me = c.get("personId");
	if (added?.meta.changes && person !== me) {
		c.executionCtx.waitUntil(tellAboutReaction(c.env, { list, person, entry }, me));
	}
	return found?.results.length ? c.body(null, 204) : c.json({ error: "no_entry" }, 404);
});

listTalk.delete(`${entryPath}/reactions/:reaction`, async (c) => {
	const { list, person, entry, reaction } = c.req.param();
	await c.env.DB.prepare(
		`DELETE FROM list_reactions WHERE author_id = ? AND list_id = ? AND person_id = ?
			AND entry_id = ? AND reaction = ?`,
	)
		.bind(c.get("personId"), list, person, entry, reaction)
		.run();
	return c.body(null, 204);
});

/** The phone sends back the time it got with the list, so that nothing in between is missed. */
listTalk.put("/lists/:list/seen", bodyLimit({ maxSize: 1024 }), async (c) => {
	const sent: unknown = await c.req.json().catch(() => undefined);
	const at = typeof sent === "object" && sent !== null && "at" in sent ? sent.at : undefined;
	if (!Number.isSafeInteger(at)) {
		return c.json({ error: "invalid_time" }, 400);
	}
	const { meta } = await c.env.DB.prepare(
		`UPDATE list_people SET seen_at = max(coalesce(seen_at, 0), min(?3, unixepoch()))
		WHERE person_id = ?1 AND list_id = ?2 AND joined_at IS NOT NULL
			AND EXISTS (SELECT 1 FROM lists WHERE id = ?2 AND ${mayOpen})`,
	)
		.bind(c.get("personId"), c.req.param("list"), at)
		.run();
	return meta.changes ? c.body(null, 204) : c.json({ error: "no_list" }, 404);
});

/** The most people who hear about one comment, besides whoever's visit it is. */
const mostTold = 20;

/**
 * Whether person ?1 can see comment ?5, by ?6, on the visit ?4 of ?3 in list ?2. The column says
 * whether they are in the list, because everyone else opens it from the public ones. For a reaction,
 * ?5 is null.
 */
const canHear = `SELECT 1 AS inside ${inList} AND entry.person_id = ?3 AND entry.entry_id = ?4
		AND ${isIn} AND NOT ${areApart("?1", "?6")}
	UNION ALL SELECT 0 ${shownVisits} AND lists.id = ?2 AND entry.person_id = ?3 AND entry.entry_id = ?4
		AND NOT ${isIn} AND EXISTS (SELECT 1 FROM list_comments AS talk WHERE talk.id = ?5 AND ${isHeard})`;

type Entry = { list: string; person: string; entry: string };
type Comment = Entry & { comment: string };

/** Tells whoever's visit it is, if they can see it in the list themselves. */
async function tellAboutReaction(
	env: Cloudflare.Env,
	{ list, person, entry }: Entry,
	from: string,
) {
	try {
		if (await env.DB.prepare(canHear).bind(person, list, person, entry, null, from).first()) {
			await tell(env, {
				kind: "reactions",
				list,
				from,
				to: person,
				did: "reacted to your visit",
				// One person's reactions to one visit are one piece of news.
				replaces: (await hashOf(`${list} ${person} ${entry} ${from}`)).slice(0, 64),
				opens: { person, entry },
			});
		}
	} catch (error) {
		console.error(problemOf(error));
	}
}

/** Tells whoever's visit it is, and those who said something about it before. */
async function tellAboutComment(
	env: Cloudflare.Env,
	{ list, person, entry, comment }: Comment,
	from: string,
) {
	try {
		const { results } = await env.DB.prepare(
			`SELECT id FROM (SELECT ?2 AS id, 1 AS isTheirs, 0 AS latest
				UNION ALL SELECT author_id, 0, max(created_at) FROM list_comments
				WHERE list_id = ?1 AND person_id = ?2 AND entry_id = ?3 AND author_id <> ?2 GROUP BY author_id)
			WHERE id <> ?4 AND ${wants("comments", "id")}
			ORDER BY isTheirs DESC, latest DESC LIMIT ${mostTold + 1}`,
		)
			.bind(list, person, entry, from)
			.all<{ id: string }>();
		await Promise.all(
			results.map(async ({ id }) => {
				const heard = await env.DB.prepare(canHear)
					.bind(id, list, person, entry, comment, from)
					.first<{ inside: number }>();
				if (heard) {
					await tell(env, {
						kind: "comments",
						list,
						from,
						to: id,
						did: id === person ? "commented on your visit" : "commented after you",
						opens: { person, entry, isPublic: heard.inside === 0 },
					});
				}
			}),
		);
	} catch (error) {
		console.error(problemOf(error));
	}
}

function wordsFrom(sent: unknown) {
	const words = typeof sent === "object" && sent !== null && "words" in sent ? sent.words : "";
	const tidy = typeof words === "string" ? words.trim() : "";
	return tidy.length <= longestComment ? tidy : undefined;
}
